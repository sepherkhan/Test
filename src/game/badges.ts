/**
 * BADGES WALL: about 20 calm profile badges in four groups.
 *
 * Pure data + rules, no DOM and no storage access:
 *   - `BADGES` is the single list of badge ids, names (English + simplified Chinese),
 *     plain rules (English + simplified Chinese), icon shape and two icon colors.
 *   - A badge is earned once and kept forever in `save.badges` as `{ id, at, date }`.
 *   - `backfillBadges` runs once on old saves (`save.badgeMigration < 1`): it awards only
 *     the badges the existing save already proves and never touches SPARKS.
 *   - Countable badges expose a `{ value, target }` progress for the wall and the popup.
 *   - Badges pay no SPARKS and have no timers, no spending requirements and no gameplay effect.
 *   - Crate and secret rules read the live crate catalogues, so new crates are picked up
 *     without touching this file.
 */

import { getLevel, LEVELS_TABLE, MAX_LEVEL } from './levels';
import { CRATE_LOOT_CATALOGUES, isSkinId, STARTER_SKIN_ID } from './skins';
import { readWave5bBadgeCounter } from './wave5bLeadCounters';
import { summarizeCampaign, type CampaignState } from './campaignSave';
import { DAILY_HUB_QUEST_IDS } from './daily';
import type { SaveState } from './save';
import { t } from './strings';

export type BadgeGroupId = 'progress' | 'collection' | 'play' | 'online' | 'crates' | 'campaign' | 'daily' | 'score' | 'fun';

/** Fixed group colours for the five wave-2 groups. */
export const BADGE_GROUP_COLORS: Readonly<Record<'crates' | 'campaign' | 'daily' | 'score' | 'fun', string>> = Object.freeze({
  crates: '#FFD36B',
  campaign: '#35F2FF',
  daily: '#38E07B',
  score: '#FF3EA5',
  fun: '#8A5CFF',
});
/** Groups whose rules can be proven from existing save and campaign data for one-time backfill. */
export const BACKFILL_GROUPS: readonly BadgeGroupId[] = ['crates', 'campaign', 'score'];

export type BadgeId =
  | 'first_run'
  | 'level_10'
  | 'level_20'
  | 'level_30'
  | 'level_40'
  | 'level_50'
  | 'level_60'
  | 'boss_clears'
  | 'first_skin'
  | 'crate_complete'
  | 'first_secret'
  | 'three_secrets'
  | 'all_crates'
  | 'streak_3'
  | 'streak_7'
  | 'streak_30'
  | 'runs_10'
  | 'runs_100'
  | 'first_online'
  | 'wins_10'
  | 'sparks_10k'
  | 'ach_col_25'
  | 'ach_col_50'
  | 'ach_col_75'
  | 'ach_col_100'
  | 'ach_col_120'
  | 'ach_camp_20'
  | 'ach_camp_40'
  | 'ach_camp_60'
  | 'ach_stars_90'
  | 'ach_stars_180'
  | 'ach_daily_1'
  | 'ach_daily_7'
  | 'ach_daily_30'
  | 'ach_streak_30'
  | 'ach_score_1k'
  | 'ach_score_5k'
  | 'ach_score_10k'
  | 'ach_score_25k'
  | 'ach_clean_10'
  | 'ach_revive_10'
  | 'ach_quick_10'
  | 'ach_inf_300'
  | 'ach_ticket_5'
  | 'ach_glow800'
  | 'ach_run3min'
  | 'ach_star15'
  | 'ach_combo50'
  | 'ach_revive1'
  | 'ach_crate5'
  | 'ach_questall'
  | 'ach_streak7'
  | 'ach_duel5'
  | 'ach_lvl65'
  | 'ach_skins30'
  | 'ach_season5'
  | 'ach_week100'
  | 'ach_lvl70'
  | 'ach_skins60'
  | 'ach_glow10000'
  | 'ach_streak28'
  | 'ach_run10min'
  | 'ach_star210'
  | 'ach_lvl100'
  | 'ach_allquest30'
  | 'w4_skins_25'
  | 'w4_skins_75'
  | 'w4_crates_20'
  | 'w4_epic_10'
  | 'w4_crate_full'
  | 'w4_daily_25'
  | 'w4_daily_100'
  | 'w4_week_top10'
  | 'w4_week_top1'
  | 'w4_season_10'
  | 'w4_season_top'
  | 'w4_calm_10'
  | 'w4_calm_50'
  | 'w4_boss1'
  | 'w4_boss2'
  | 'w4_boss3'
  | 'w4_boss4'
  | 'w4_level_65'
  | 'w4_level_70'
  | 'w4_inf_60'
  | 'w4_inf_150'
  | 'w4_quick_5'
  | 'w4_quick_25'
  | 'w4_duel_power_10'
  | 'w4_duel_power_50'
  | 'w5_col1'
  | 'w5_col110'
  | 'w5_colcrate'
  | 'w5_dup1'
  | 'w5_dup50'
  | 'w5_wk1'
  | 'w5_wk8'
  | 'w5_s1'
  | 'w5_s6'
  | 'w5_c1'
  | 'w5_c10'
  | 'w5_c50'
  | 'w5_g1'
  | 'w5_lv70'
  | 'w5_q1'
  | 'w5_q7'
  | 'w5_q30'
  | 'w5_p1'
  | 'w5_p5'
  | 'w5_sh1'
  | 'w5_sh10'
  | 'w5_lv10'
  | 'w5_inf1'
  | 'w5_inf10'
  | 'w5_s2'
  | 'season2_deep_tide';

export type BadgeShape =
  | 'flag'
  | 'step'
  | 'crown'
  | 'orb'
  | 'box'
  | 'gem'
  | 'sparkle'
  | 'flame'
  | 'bolt'
  | 'duel'
  | 'trophy'
  | 'star';

export interface BadgeGroup {
  id: BadgeGroupId;
  label: string;
  labelZh: string;
  /** Wave-2 group colour used by the group icon and its badge tiles. */
  color?: string;
}

export interface BadgeDef {
  id: BadgeId;
  group: BadgeGroupId;
  name: string;
  nameZh: string;
  /** Plain rule shown on the wall and in the popup, also when the badge is locked. */
  rule: string;
  ruleZh: string;
  shape: BadgeShape;
  /** Two colors for the code-drawn icon: [shape, background]. */
  colors: readonly [string, string];
  /** SPARKS paid once when this badge is earned. Old wave-1 badges pay 0. */
  reward?: number;
  /** Wave-3 max-value counter: the progress line reads "Best {n}". */
  progressBest?: boolean;
  /** Wave-4 tier label (bronze / silver / gold). */
  tier?: 'bronze' | 'silver' | 'gold';
  /** Wave 5a badges never auto-pay and never backfill; the player claims them. */
  claimTap?: boolean;
}

export const BADGE_GROUPS: readonly BadgeGroup[] = [
  { id: 'progress', label: 'PROGRESS', labelZh: '进度' },
  { id: 'collection', label: 'COLLECTION', labelZh: '收藏' },
  { id: 'play', label: 'PLAY', labelZh: '游玩' },
  { id: 'online', label: 'ONLINE & SPARKS', labelZh: '对战与 SPARKS' },
  { id: 'crates', label: 'Crate Collector', labelZh: '收集里程碑', color: BADGE_GROUP_COLORS.crates },
  { id: 'campaign', label: 'Campaign and Stars', labelZh: '战役与星星', color: BADGE_GROUP_COLORS.campaign },
  { id: 'daily', label: 'Daily Habit', labelZh: '每日习惯', color: BADGE_GROUP_COLORS.daily },
  { id: 'score', label: 'Score', labelZh: '分数', color: BADGE_GROUP_COLORS.score },
  { id: 'fun', label: 'Skill and Fun', labelZh: '技巧与乐趣', color: BADGE_GROUP_COLORS.fun },
];

function achBadge(id: BadgeId, group: BadgeGroupId, shape: BadgeShape, color: string, bg: string, reward: number): BadgeDef {
  return {
    id,
    group,
    name: t(`badge.${id}.name`),
    nameZh: t(`badge.${id}.name`, 'zh'),
    rule: t(`badge.${id}.rule`),
    ruleZh: t(`badge.${id}.rule`, 'zh'),
    shape,
    colors: [color, bg],
    reward,
  };
}

/** Wave-3 badge: same paid fields as wave 2, plus the optional "Best {n}" progress style. */
function wave3Badge(
  id: BadgeId,
  group: BadgeGroupId,
  shape: BadgeShape,
  color: string,
  bg: string,
  reward: number,
  progressBest = false,
): BadgeDef {
  const def = achBadge(id, group, shape, color, bg, reward);
  if (progressBest) def.progressBest = true;
  return def;
}

function wave4Badge(
  id: BadgeId,
  group: BadgeGroupId,
  shape: BadgeShape,
  color: string,
  bg: string,
  reward: number,
  tier: 'bronze' | 'silver' | 'gold',
  progressBest = false,
): BadgeDef {
  const def = achBadge(id, group, shape, color, bg, reward);
  def.tier = tier;
  if (progressBest) def.progressBest = true;
  return def;
}

function wave5Badge(
  id: BadgeId,
  group: BadgeGroupId,
  shape: BadgeShape,
  color: string,
  bg: string,
  reward: number,
  tier: 'bronze' | 'silver' | 'gold',
): BadgeDef {
  return {
    id,
    group,
    name: t(`badge.${id}.name`),
    nameZh: t(`badge.${id}.name`, 'zh'),
    rule: t(`badge.${id}.rule`),
    ruleZh: t(`badge.${id}.rule`, 'zh'),
    shape,
    colors: [color, bg],
    reward,
    tier,
    claimTap: true,
  };
}

export const BADGES: readonly BadgeDef[] = [
  // Progress: 8
  {
    id: 'first_run',
    group: 'progress',
    name: 'First Run',
    nameZh: '初次启程',
    rule: 'Finish your first run.',
    ruleZh: '完成第一次游戏。',
    shape: 'flag',
    colors: ['#67e8f9', '#0e7490'],
  },
  {
    id: 'level_10',
    group: 'progress',
    name: 'Level 10',
    nameZh: '第十关',
    rule: 'Clear Level 10.',
    ruleZh: '通关第 10 关。',
    shape: 'step',
    colors: ['#7dd3fc', '#0369a1'],
  },
  {
    id: 'level_20',
    group: 'progress',
    name: 'Level 20',
    nameZh: '第二十关',
    rule: 'Clear Level 20.',
    ruleZh: '通关第 20 关。',
    shape: 'step',
    colors: ['#5eead4', '#0f766e'],
  },
  {
    id: 'level_30',
    group: 'progress',
    name: 'Level 30',
    nameZh: '第三十关',
    rule: 'Clear Level 30.',
    ruleZh: '通关第 30 关。',
    shape: 'step',
    colors: ['#86efac', '#15803d'],
  },
  {
    id: 'level_40',
    group: 'progress',
    name: 'Level 40',
    nameZh: '第四十关',
    rule: 'Clear Level 40.',
    ruleZh: '通关第 40 关。',
    shape: 'step',
    colors: ['#fde68a', '#b45309'],
  },
  {
    id: 'level_50',
    group: 'progress',
    name: 'Level 50',
    nameZh: '第五十关',
    rule: 'Clear Level 50.',
    ruleZh: '通关第 50 关。',
    shape: 'step',
    colors: ['#fdba74', '#c2410c'],
  },
  {
    id: 'level_60',
    group: 'progress',
    name: 'Level 60',
    nameZh: '第六十关',
    rule: 'Clear Level 60.',
    ruleZh: '通关第 60 关。',
    shape: 'step',
    colors: ['#fda4af', '#be123c'],
  },
  {
    id: 'boss_clears',
    group: 'progress',
    name: 'Boss Breaker',
    nameZh: '击败首领',
    rule: 'Clear every boss level.',
    ruleZh: '通关全部首领关卡。',
    shape: 'crown',
    colors: ['#fcd34d', '#92400e'],
  },

  // Collection: 5
  {
    id: 'first_skin',
    group: 'collection',
    name: 'New Look',
    nameZh: '第一套新皮肤',
    rule: 'Own a skin beyond the starter.',
    ruleZh: '拥有初始皮肤以外的一款皮肤。',
    shape: 'orb',
    colors: ['#c4b5fd', '#5b21b6'],
  },
  {
    id: 'crate_complete',
    group: 'collection',
    name: 'Full Crate',
    nameZh: '集齐一箱',
    rule: 'Own every skin in one crate.',
    ruleZh: '集齐任意一个箱子的全部皮肤。',
    shape: 'box',
    colors: ['#93c5fd', '#1d4ed8'],
  },
  {
    id: 'first_secret',
    group: 'collection',
    name: 'Secret Found',
    nameZh: '发现隐藏款',
    rule: 'Own a secret skin.',
    ruleZh: '拥有一款隐藏款皮肤。',
    shape: 'gem',
    colors: ['#f9a8d4', '#be185d'],
  },
  {
    id: 'three_secrets',
    group: 'collection',
    name: 'Secret Trio',
    nameZh: '三款隐藏',
    rule: 'Own 3 secret skins.',
    ruleZh: '拥有 3 款隐藏款皮肤。',
    shape: 'gem',
    colors: ['#f0abfc', '#86198f'],
  },
  {
    id: 'all_crates',
    group: 'collection',
    name: 'Crate Master',
    nameZh: '集齐全部箱子',
    rule: 'Own every skin in all crates.',
    ruleZh: '集齐所有箱子的全部皮肤。',
    shape: 'sparkle',
    colors: ['#fef08a', '#a16207'],
  },

  // Play: 5
  {
    id: 'streak_3',
    group: 'play',
    name: '3-Day Streak',
    nameZh: '连续 3 天',
    rule: 'Play on 3 days in a row.',
    ruleZh: '连续 3 天游玩。',
    shape: 'flame',
    colors: ['#fdba74', '#b45309'],
  },
  {
    id: 'streak_7',
    group: 'play',
    name: '7-Day Streak',
    nameZh: '连续 7 天',
    rule: 'Play on 7 days in a row.',
    ruleZh: '连续 7 天游玩。',
    shape: 'flame',
    colors: ['#fcd34d', '#c2410c'],
  },
  {
    id: 'streak_30',
    group: 'play',
    name: '30-Day Streak',
    nameZh: '连续 30 天',
    rule: 'Play on 30 days in a row.',
    ruleZh: '连续 30 天游玩。',
    shape: 'flame',
    colors: ['#fda4af', '#9f1239'],
  },
  {
    id: 'runs_10',
    group: 'play',
    name: '10 Runs',
    nameZh: '10 次游戏',
    rule: 'Finish 10 runs.',
    ruleZh: '完成 10 次游戏。',
    shape: 'bolt',
    colors: ['#67e8f9', '#155e75'],
  },
  {
    id: 'runs_100',
    group: 'play',
    name: '100 Runs',
    nameZh: '100 次游戏',
    rule: 'Finish 100 runs.',
    ruleZh: '完成 100 次游戏。',
    shape: 'bolt',
    colors: ['#c4b5fd', '#6d28d9'],
  },

  // Online & SPARKS: 3
  {
    id: 'first_online',
    group: 'online',
    name: 'First 1v1',
    nameZh: '首场对战',
    rule: 'Finish your first 1v1 match.',
    ruleZh: '完成第一场 1v1 对战。',
    shape: 'duel',
    colors: ['#7dd3fc', '#1e40af'],
  },
  {
    id: 'wins_10',
    group: 'online',
    name: '10 Wins',
    nameZh: '10 场胜利',
    rule: 'Win 10 1v1 matches.',
    ruleZh: '赢得 10 场 1v1 对战。',
    shape: 'trophy',
    colors: ['#fde68a', '#b45309'],
  },
  {
    id: 'sparks_10k',
    group: 'online',
    name: 'Spark Earner',
    nameZh: '一万 SPARKS',
    rule: 'Earn 10,000 SPARKS in total.',
    ruleZh: '累计获得 10,000 SPARKS。',
    shape: 'star',
    colors: ['#fde047', '#a16207'],
  },

  // Wave 2: Crate Collector (5)
  achBadge('ach_col_25', 'crates', 'box', '#FFD36B', '#3a2606', 20),
  achBadge('ach_col_50', 'crates', 'box', '#FFD36B', '#3a2606', 30),
  achBadge('ach_col_75', 'crates', 'gem', '#FFD36B', '#3a2606', 40),
  achBadge('ach_col_100', 'crates', 'orb', '#FFD36B', '#3a2606', 60),
  achBadge('ach_col_120', 'crates', 'sparkle', '#FFD36B', '#3a2606', 100),

  // Wave 2: Campaign and Stars (5)
  achBadge('ach_camp_20', 'campaign', 'flag', '#35F2FF', '#063a42', 20),
  achBadge('ach_camp_40', 'campaign', 'step', '#35F2FF', '#063a42', 30),
  achBadge('ach_camp_60', 'campaign', 'crown', '#35F2FF', '#063a42', 60),
  achBadge('ach_stars_90', 'campaign', 'star', '#35F2FF', '#063a42', 30),
  achBadge('ach_stars_180', 'campaign', 'sparkle', '#35F2FF', '#063a42', 100),

  // Wave 2: Daily Habit (4)
  achBadge('ach_daily_1', 'daily', 'flag', '#38E07B', '#06381d', 20),
  achBadge('ach_daily_7', 'daily', 'flame', '#38E07B', '#06381d', 30),
  achBadge('ach_daily_30', 'daily', 'star', '#38E07B', '#06381d', 50),
  achBadge('ach_streak_30', 'daily', 'bolt', '#38E07B', '#06381d', 80),

  // Wave 2: Score (4)
  achBadge('ach_score_1k', 'score', 'star', '#FF3EA5', '#3c0721', 20),
  achBadge('ach_score_5k', 'score', 'bolt', '#FF3EA5', '#3c0721', 30),
  achBadge('ach_score_10k', 'score', 'trophy', '#FF3EA5', '#3c0721', 50),
  achBadge('ach_score_25k', 'score', 'crown', '#FF3EA5', '#3c0721', 80),

  // Wave 2: Skill and Fun (5)
  achBadge('ach_clean_10', 'fun', 'trophy', '#8A5CFF', '#1e1147', 40),
  achBadge('ach_revive_10', 'fun', 'flame', '#8A5CFF', '#1e1147', 30),
  achBadge('ach_quick_10', 'fun', 'duel', '#8A5CFF', '#1e1147', 40),
  achBadge('ach_inf_300', 'fun', 'bolt', '#8A5CFF', '#1e1147', 40),
  achBadge('ach_ticket_5', 'fun', 'gem', '#8A5CFF', '#1e1147', 30),

  // Wave 3 (21 shipped badges, 1,115 SPARKS), mixed into the thematic groups above.
  // Spec item 18 ach_skins100 (Hundred Skins, own 100 skins) is dropped: live wave-2
  // ach_col_100 has the same rule (own 100 skins), so one action must not pay twice.
  wave3Badge('ach_glow800', 'score', 'sparkle', '#FF3EA5', '#3c0721', 20),
  wave3Badge('ach_run3min', 'score', 'star', '#FF3EA5', '#3c0721', 20, true),
  wave3Badge('ach_star15', 'campaign', 'star', '#35F2FF', '#063a42', 20, true),
  wave3Badge('ach_combo50', 'score', 'bolt', '#FF3EA5', '#3c0721', 20, true),
  wave3Badge('ach_revive1', 'fun', 'flame', '#8A5CFF', '#1e1147', 15),
  wave3Badge('ach_crate5', 'crates', 'box', '#FFD36B', '#3a2606', 20),
  wave3Badge('ach_questall', 'daily', 'flag', '#38E07B', '#06381d', 30),
  wave3Badge('ach_streak7', 'daily', 'flame', '#38E07B', '#06381d', 40, true),
  wave3Badge('ach_duel5', 'fun', 'duel', '#8A5CFF', '#1e1147', 30),
  wave3Badge('ach_lvl65', 'campaign', 'step', '#35F2FF', '#063a42', 40, true),
  wave3Badge('ach_skins30', 'crates', 'orb', '#FFD36B', '#3a2606', 40, true),
  wave3Badge('ach_season5', 'daily', 'sparkle', '#38E07B', '#06381d', 50, true),
  wave3Badge('ach_week100', 'fun', 'trophy', '#8A5CFF', '#1e1147', 50, true),
  wave3Badge('ach_lvl70', 'campaign', 'crown', '#35F2FF', '#063a42', 60, true),
  wave3Badge('ach_skins60', 'crates', 'gem', '#FFD36B', '#3a2606', 60, true),
  wave3Badge('ach_glow10000', 'score', 'sparkle', '#FF3EA5', '#3c0721', 80),
  wave3Badge('ach_streak28', 'daily', 'flame', '#38E07B', '#06381d', 80, true),
  wave3Badge('ach_run10min', 'score', 'trophy', '#FF3EA5', '#3c0721', 100, true),
  wave3Badge('ach_star210', 'campaign', 'sparkle', '#35F2FF', '#063a42', 120, true),
  wave3Badge('ach_lvl100', 'campaign', 'trophy', '#35F2FF', '#063a42', 120, true),
  wave3Badge('ach_allquest30', 'daily', 'star', '#38E07B', '#06381d', 100),

  // Wave 4 (25 badges, 1,450 SPARKS), appended in fixed spec order.
  wave4Badge('w4_skins_25', 'crates', 'orb', '#FFD36B', '#3a2606', 30, 'bronze'),
  wave4Badge('w4_skins_75', 'crates', 'gem', '#FFD36B', '#3a2606', 50, 'silver'),
  wave4Badge('w4_crates_20', 'crates', 'box', '#FFD36B', '#3a2606', 50, 'silver'),
  wave4Badge('w4_epic_10', 'crates', 'sparkle', '#FFD36B', '#3a2606', 50, 'silver'),
  wave4Badge('w4_crate_full', 'crates', 'crown', '#FFD36B', '#3a2606', 80, 'gold'),
  wave4Badge('w4_daily_25', 'daily', 'flag', '#38E07B', '#06381d', 30, 'bronze'),
  wave4Badge('w4_daily_100', 'daily', 'trophy', '#38E07B', '#06381d', 80, 'gold'),
  wave4Badge('w4_week_top10', 'fun', 'trophy', '#8A5CFF', '#1e1147', 30, 'bronze'),
  wave4Badge('w4_week_top1', 'fun', 'crown', '#8A5CFF', '#1e1147', 100, 'gold'),
  wave4Badge('w4_season_10', 'daily', 'step', '#38E07B', '#06381d', 30, 'bronze', true),
  wave4Badge('w4_season_top', 'daily', 'crown', '#38E07B', '#06381d', 100, 'gold', true),
  wave4Badge('w4_calm_10', 'fun', 'flame', '#8A5CFF', '#1e1147', 30, 'bronze'),
  wave4Badge('w4_calm_50', 'fun', 'star', '#8A5CFF', '#1e1147', 50, 'silver'),
  wave4Badge('w4_boss1', 'campaign', 'crown', '#35F2FF', '#063a42', 50, 'silver'),
  wave4Badge('w4_boss2', 'campaign', 'step', '#35F2FF', '#063a42', 50, 'silver'),
  wave4Badge('w4_boss3', 'campaign', 'step', '#35F2FF', '#063a42', 50, 'silver'),
  wave4Badge('w4_boss4', 'campaign', 'trophy', '#35F2FF', '#063a42', 80, 'gold'),
  wave4Badge('w4_level_65', 'campaign', 'step', '#35F2FF', '#063a42', 60, 'silver', true),
  wave4Badge('w4_level_70', 'campaign', 'trophy', '#35F2FF', '#063a42', 120, 'gold', true),
  wave4Badge('w4_inf_60', 'score', 'bolt', '#FF3EA5', '#3c0721', 50, 'silver', true),
  wave4Badge('w4_inf_150', 'score', 'star', '#FF3EA5', '#3c0721', 100, 'gold', true),
  wave4Badge('w4_quick_5', 'fun', 'duel', '#8A5CFF', '#1e1147', 30, 'bronze'),
  wave4Badge('w4_quick_25', 'fun', 'flag', '#8A5CFF', '#1e1147', 60, 'silver'),
  wave4Badge('w4_duel_power_10', 'fun', 'sparkle', '#8A5CFF', '#1e1147', 30, 'bronze'),
  wave4Badge('w4_duel_power_50', 'fun', 'bolt', '#8A5CFF', '#1e1147', 60, 'silver'),

  // Wave 5a: 14 claim-tap badges, 740 SPARKS.
  wave5Badge('w5_col1', 'collection', 'orb', '#c4b5fd', '#5b21b6', 30, 'bronze'),
  wave5Badge('w5_col110', 'collection', 'gem', '#f0abfc', '#86198f', 80, 'gold'),
  wave5Badge('w5_colcrate', 'collection', 'box', '#93c5fd', '#1d4ed8', 50, 'silver'),
  wave5Badge('w5_dup1', 'collection', 'sparkle', '#fde68a', '#92400e', 20, 'bronze'),
  wave5Badge('w5_dup50', 'collection', 'star', '#fcd34d', '#b45309', 80, 'gold'),
  wave5Badge('w5_wk1', 'online', 'flag', '#7dd3fc', '#1e40af', 30, 'bronze'),
  wave5Badge('w5_wk8', 'online', 'trophy', '#fde68a', '#b45309', 80, 'gold'),
  wave5Badge('w5_s1', 'progress', 'step', '#86efac', '#15803d', 30, 'bronze'),
  wave5Badge('w5_s6', 'progress', 'crown', '#fcd34d', '#92400e', 100, 'gold'),
  wave5Badge('w5_c1', 'play', 'orb', '#67e8f9', '#0e7490', 30, 'bronze'),
  wave5Badge('w5_c10', 'play', 'flame', '#67e8f9', '#155e75', 60, 'silver'),
  wave5Badge('w5_c50', 'play', 'star', '#c4b5fd', '#6d28d9', 90, 'gold'),
  wave5Badge('w5_g1', 'progress', 'flag', '#5eead4', '#0f766e', 30, 'bronze'),
  wave5Badge('w5_lv70', 'progress', 'step', '#fda4af', '#be123c', 30, 'bronze'),

  // Wave 5b: 11 claim-tap badges, 660 SPARKS.
  wave5Badge('w5_q1', 'progress', 'flag', '#5eead4', '#0f766e', 30, 'bronze'),
  wave5Badge('w5_q7', 'progress', 'step', '#7dd3fc', '#0369a1', 60, 'silver'),
  wave5Badge('w5_q30', 'progress', 'crown', '#fcd34d', '#92400e', 120, 'gold'),
  wave5Badge('w5_p1', 'play', 'orb', '#67e8f9', '#0e7490', 30, 'bronze'),
  wave5Badge('w5_p5', 'play', 'crown', '#f0abfc', '#86198f', 100, 'gold'),
  wave5Badge('w5_sh1', 'online', 'sparkle', '#93c5fd', '#1d4ed8', 30, 'bronze'),
  wave5Badge('w5_sh10', 'online', 'star', '#fde68a', '#b45309', 60, 'silver'),
  wave5Badge('w5_lv10', 'progress', 'flag', '#86efac', '#15803d', 60, 'silver'),
  wave5Badge('w5_inf1', 'play', 'bolt', '#7dd3fc', '#1e40af', 30, 'bronze'),
  wave5Badge('w5_inf10', 'play', 'star', '#c4b5fd', '#6d28d9', 80, 'gold'),
  wave5Badge('w5_s2', 'progress', 'gem', '#fda4af', '#be123c', 60, 'silver'),
  {
    id: 'season2_deep_tide',
    group: 'progress',
    name: t('badge.season2_deep_tide.name'),
    nameZh: t('badge.season2_deep_tide.name', 'zh'),
    rule: t('badge.season2_deep_tide.rule'),
    ruleZh: t('badge.season2_deep_tide.rule', 'zh'),
    shape: 'gem',
    colors: ['#2EE6D6', '#063a42'],
    reward: 0,
  },
];

/** Wave-3 badge ids in fixed catalogue order (spec ach_skins100 dropped as a wave-2 duplicate). */
export const WAVE3_BADGE_IDS: readonly BadgeId[] = [
  'ach_glow800',
  'ach_run3min',
  'ach_star15',
  'ach_combo50',
  'ach_revive1',
  'ach_crate5',
  'ach_questall',
  'ach_streak7',
  'ach_duel5',
  'ach_lvl65',
  'ach_skins30',
  'ach_season5',
  'ach_week100',
  'ach_lvl70',
  'ach_skins60',
  'ach_glow10000',
  'ach_streak28',
  'ach_run10min',
  'ach_star210',
  'ach_lvl100',
  'ach_allquest30',
];

/** Wave-4 badge ids in fixed spec order. */
export const WAVE4_BADGE_IDS: readonly BadgeId[] = [
  'w4_skins_25',
  'w4_skins_75',
  'w4_crates_20',
  'w4_epic_10',
  'w4_crate_full',
  'w4_daily_25',
  'w4_daily_100',
  'w4_week_top10',
  'w4_week_top1',
  'w4_season_10',
  'w4_season_top',
  'w4_calm_10',
  'w4_calm_50',
  'w4_boss1',
  'w4_boss2',
  'w4_boss3',
  'w4_boss4',
  'w4_level_65',
  'w4_level_70',
  'w4_inf_60',
  'w4_inf_150',
  'w4_quick_5',
  'w4_quick_25',
  'w4_duel_power_10',
  'w4_duel_power_50',
];

/** True when an id is one of the 25 wave-4 badges. */
export function isWave4BadgeId(id: unknown): boolean {
  return typeof id === 'string' && (WAVE4_BADGE_IDS as readonly string[]).includes(id);
}

/** Wave 5a badge ids in exact brief order. */
export const WAVE5A_BADGE_IDS: readonly BadgeId[] = [
  'w5_col1',
  'w5_col110',
  'w5_colcrate',
  'w5_dup1',
  'w5_dup50',
  'w5_wk1',
  'w5_wk8',
  'w5_s1',
  'w5_s6',
  'w5_c1',
  'w5_c10',
  'w5_c50',
  'w5_g1',
  'w5_lv70',
];
/** Wave 5b badge ids in exact brief order. */
export const WAVE5B_BADGE_IDS: readonly BadgeId[] = [
  'w5_q1',
  'w5_q7',
  'w5_q30',
  'w5_p1',
  'w5_p5',
  'w5_sh1',
  'w5_sh10',
  'w5_lv10',
  'w5_inf1',
  'w5_inf10',
  'w5_s2',
];

/** All wave 5 claim-tap badge ids: 5a then 5b in brief order. */
export const WAVE5_BADGE_IDS: readonly BadgeId[] = [...WAVE5A_BADGE_IDS, ...WAVE5B_BADGE_IDS];
export const WAVE5_BADGE_COUNT = WAVE5_BADGE_IDS.length;

export const WAVE5A_REWARD_TOTAL = 740;
export const WAVE5A_TIER_TOTALS = Object.freeze({ bronze: 200, silver: 110, gold: 430 });
export const WAVE5B_REWARD_TOTAL = 660;
export const WAVE5B_TIER_TOTALS = Object.freeze({ bronze: 120, silver: 240, gold: 300 });
export const WAVE5_REWARD_TOTAL = WAVE5A_REWARD_TOTAL + WAVE5B_REWARD_TOTAL;

export function isWave5BadgeId(id: unknown): boolean {
  return typeof id === 'string' && (WAVE5_BADGE_IDS as readonly string[]).includes(id);
}
export function isWave5ABadgeId(id: unknown): boolean {
  return typeof id === 'string' && (WAVE5A_BADGE_IDS as readonly string[]).includes(id);
}
export function isWave5BBadgeId(id: unknown): boolean {
  return typeof id === 'string' && (WAVE5B_BADGE_IDS as readonly string[]).includes(id);
}

export const WAVE5A_COUNTERS: Readonly<Record<string, { counter: string; threshold: number }>> = Object.freeze({
  w5_col1: { counter: 'ownedSkins', threshold: 1 },
  w5_col110: { counter: 'ownedSkins', threshold: 110 },
  w5_colcrate: { counter: 'fullCrates', threshold: 1 },
  w5_dup1: { counter: 'dupes', threshold: 1 },
  w5_dup50: { counter: 'dupes', threshold: 50 },
  w5_wk1: { counter: 'weeklyPosts', threshold: 1 },
  w5_wk8: { counter: 'weeklyPosts', threshold: 8 },
  w5_s1: { counter: 'seasonClaims', threshold: 1 },
  w5_s6: { counter: 'seasonClaims', threshold: 6 },
  w5_c1: { counter: 'calmRuns', threshold: 1 },
  w5_c10: { counter: 'calmRuns', threshold: 10 },
  w5_c50: { counter: 'calmRuns', threshold: 50 },
  w5_g1: { counter: 'guideDone', threshold: 1 },
  w5_lv70: { counter: 'levelSelectReach', threshold: 70 },
});

/** Total SPARKS paid by all rewarding badges (wave 2: 1,030 + wave 3: 1,115 + wave 4: 1,450 + wave 5a: 740 + wave 5b: 660). */
export const BADGE_REWARD_TOTAL = BADGES.reduce((sum, badge) => sum + (badge.reward ?? 0), 0);

/** Total SPARKS paid by the shipped wave-3 badges (1,115; 1,195 minus the dropped 80 SPARKS duplicate). */
export const WAVE3_REWARD_TOTAL = BADGES.filter((badge) => WAVE3_BADGE_IDS.includes(badge.id)).reduce(
  (sum, badge) => sum + (badge.reward ?? 0),
  0,
);

/** Total SPARKS paid by the 25 wave-4 badges (1,450). */
export const WAVE4_REWARD_TOTAL = BADGES.filter((badge) => WAVE4_BADGE_IDS.includes(badge.id)).reduce(
  (sum, badge) => sum + (badge.reward ?? 0),
  0,
);

/** Wave-4 counter + operator + threshold keys for the overlap gate. */
export const WAVE4_COUNTER_RULES: Readonly<
  Record<string, { readonly counter: string; readonly operator: '>=' | '='; readonly threshold: number | boolean }>
> = Object.freeze({
  w4_skins_25: { counter: 'skinsOwned', operator: '>=', threshold: 25 },
  w4_skins_75: { counter: 'skinsOwned', operator: '>=', threshold: 75 },
  w4_crates_20: { counter: 'cratesTouched', operator: '>=', threshold: 20 },
  w4_epic_10: { counter: 'epicPlusOwned', operator: '>=', threshold: 10 },
  w4_crate_full: { counter: 'fullCrateCount', operator: '>=', threshold: 1 },
  w4_daily_25: { counter: 'dailyQuestsDone', operator: '>=', threshold: 25 },
  w4_daily_100: { counter: 'dailyQuestsDone', operator: '>=', threshold: 100 },
  w4_week_top10: { counter: 'weeklyTop10Count', operator: '>=', threshold: 1 },
  w4_week_top1: { counter: 'weeklyTop1Count', operator: '>=', threshold: 1 },
  w4_season_10: { counter: 'seasonBestTier', operator: '>=', threshold: 10 },
  // Top tier compares against the live season-tier count; the shipped track has 6 tiers.
  w4_season_top: { counter: 'seasonBestTier', operator: '>=', threshold: 6 },
  w4_calm_10: { counter: 'calmRunsDone', operator: '>=', threshold: 10 },
  w4_calm_50: { counter: 'calmRunsDone', operator: '>=', threshold: 50 },
  w4_boss1: { counter: 'boss1Cleared', operator: '=', threshold: true },
  w4_boss2: { counter: 'boss2Cleared', operator: '=', threshold: true },
  w4_boss3: { counter: 'boss3Cleared', operator: '=', threshold: true },
  w4_boss4: { counter: 'boss4Cleared', operator: '=', threshold: true },
  w4_level_65: { counter: 'levelBestCleared', operator: '>=', threshold: 65 },
  w4_level_70: { counter: 'levelBestCleared', operator: '>=', threshold: 70 },
  w4_inf_60: { counter: 'infBestMs', operator: '>=', threshold: 60000 },
  w4_inf_150: { counter: 'infBestMs', operator: '>=', threshold: 150000 },
  w4_quick_5: { counter: 'quickRoundsDone', operator: '>=', threshold: 5 },
  w4_quick_25: { counter: 'quickRoundsDone', operator: '>=', threshold: 25 },
  w4_duel_power_10: { counter: 'duelPowerupsUsed', operator: '>=', threshold: 10 },
  w4_duel_power_50: { counter: 'duelPowerupsUsed', operator: '>=', threshold: 50 },
});

export const WAVE5B_COUNTERS: Readonly<Record<string, { counter: string; threshold: number }>> = Object.freeze({
  w5_q1: { counter: 'nd.st.qDays', threshold: 1 },
  w5_q7: { counter: 'nd.st.qBest', threshold: 7 },
  w5_q30: { counter: 'nd.st.qBest', threshold: 30 },
  w5_p1: { counter: 'nd.st.pracRuns', threshold: 1 },
  w5_p5: { counter: 'nd.st.pracBosses', threshold: 5 },
  w5_sh1: { counter: 'nd.st.shares', threshold: 1 },
  w5_sh10: { counter: 'nd.st.shares', threshold: 10 },
  w5_lv10: { counter: 'nd.st.lvReplay', threshold: 10 },
  w5_inf1: { counter: 'nd.st.modRuns', threshold: 1 },
  w5_inf10: { counter: 'nd.st.modRuns', threshold: 10 },
  w5_s2: { counter: 'nd.st.seasons', threshold: 2 },
});

export const BADGE_IDS: readonly BadgeId[] = BADGES.map((badge) => badge.id);

const BADGE_INDEX: ReadonlyMap<string, BadgeDef> = new Map(BADGES.map((badge) => [badge.id, badge]));
const BADGE_ORDER: ReadonlyMap<string, number> = new Map(BADGES.map((badge, index) => [badge.id, index]));

export function isBadgeId(value: unknown): value is BadgeId {
  return typeof value === 'string' && BADGE_INDEX.has(value);
}

export function getBadge(id: string): BadgeDef | undefined {
  return BADGE_INDEX.get(id);
}

/** Earned badge record kept in the save: id, unlock time (ms) and local date. */
export interface BadgeRecord {
  id: BadgeId;
  at: number;
  date: string;
}

/** Lifetime counters used by badge rules. All are monotonic (merged with max). */
export interface SaveStats {
  /** Finished runs of any mode (Infinite, Campaign, Duel, Quick Match). */
  runs: number;
  /** Current run of consecutive play days. */
  streak: number;
  /** Longest run of consecutive play days ever reached. */
  bestStreak: number;
  /** Local YYYY-MM-DD of the latest play day, or '' when none. */
  lastPlayDate: string;
  /** Finished 1v1 matches (Quick Match and Duel challenge runs). */
  matches: number;
  /** Won 1v1 matches. */
  wins: number;
  /** Lifetime SPARKS earned from play (not counting starting balance or crate refunds). */
  sparksEarned: number;
  /** Highest score across all modes. */
  bestScore: number;
  /** Number of different days with at least one Daily Hub claim. */
  dailyDaysClaimed: number;
  /** YYYY-MM-DD of the last day that counted a Daily Hub claim, or ''. */
  lastDailyClaimDay: string;
  /** Best Daily Hub daily streak, seeded from daily.streak at migration. */
  streakBest: number;
  /** Campaign levels cleared with 0 hits. */
  flawlessClears: number;
  /** Revives bought and completed. */
  revivesUsed: number;
  /** Quick Match wins (mirrors the existing wins field). */
  quickWins: number;
  /** Best Infinite survival time in whole seconds. */
  infiniteBestTime: number;
  /** Run-ticket runs that reached the result screen. */
  ticketRuns: number;
  /** Wave 3: lifetime hazards dodged while running (never in pause, menus or duels). */
  hazardsDodged: number;
  /** Wave 3: best combo reached in one run. */
  bestCombo: number;
  /** Wave 3: paid crates opened (1x adds 1, 10x adds 10; no free box). */
  cratesOpened: number;
  /** Wave 3: duels that ended normally with both players (no disconnects). */
  duelsFinished: number;
  /** Wave 3: best season points in any season (tier 5 = 300 points). */
  seasonBestPoints: number;
  /** Wave 3: best (lowest) weekly board rank from a real server result; 0 = none. */
  weeklyBestRank: number;
  /** Wave 3: highest campaign level cleared with a verified run ticket. */
  ticketBestLevel: number;
  /** Wave 3: best Infinite run time at run end in a verified run-ticket run. */
  ticketInfiniteBestTime: number;
  /** Wave 4: unique skins claimed from crate opens. */
  skinsOwned: number;
  /** Wave 4: crates with at least one skin claimed from crate opens. */
  cratesTouched: number;
  /** Wave 4: unique epic or higher skins claimed from crate opens. */
  epicPlusOwned: number;
  /** Wave 4: crates completed (every skin owned) during crate opens. */
  fullCrateCount: number;
  /** Wave 4: daily quests claimed (quest_level, quest_crate, quest_quick). */
  dailyQuestsDone: number;
  /** Wave 4: settled weekly board results in the top 10 / at rank 1. */
  weeklyTop10Count: number;
  weeklyTop1Count: number;
  /** Wave 4: best season tier reached from real season XP only. */
  seasonBestTier: number;
  /** Wave 4: live season track tier count (0 when unknown). */
  seasonTierCount: number;
  /** Wave 4: finished saved runs with Calm Mode on at run start. */
  calmRunsDone: number;
  /** Wave 4: real boss defeats (boss 01..04). */
  boss1Cleared: boolean;
  boss2Cleared: boolean;
  boss3Cleared: boolean;
  boss4Cleared: boolean;
  /** Wave 4: highest campaign level cleared. */
  levelBestCleared: number;
  /** Wave 4: best Infinite run length at run end in milliseconds. */
  infBestMs: number;
  /** Wave 4: Quick Match rounds that ended (both sides finish or timer ends). */
  quickRoundsDone: number;
  /** Wave 4: duel power-up effects started (select / cancel do not count). */
  duelPowerupsUsed: number;
  /** Wave 5a: finished runs in Calm Play. */
  calmRuns: number;
  /** Wave 5a: scores posted to the weekly board. */
  weeklyPosts: number;
  /** Wave 5a: season reward claims. */
  seasonClaims: number;
  /** Wave 5a: first-run guide completed once (0 or 1). */
  guideDone: number;
  /** Wave 5a: highest level reached in the level select. */
  levelSelectReach: number;
}

export function emptyStats(): SaveStats {
  return {
    runs: 0,
    streak: 0,
    bestStreak: 0,
    lastPlayDate: '',
    matches: 0,
    wins: 0,
    sparksEarned: 0,
    bestScore: 0,
    dailyDaysClaimed: 0,
    lastDailyClaimDay: '',
    streakBest: 0,
    flawlessClears: 0,
    revivesUsed: 0,
    quickWins: 0,
    infiniteBestTime: 0,
    ticketRuns: 0,
    hazardsDodged: 0,
    bestCombo: 0,
    cratesOpened: 0,
    duelsFinished: 0,
    seasonBestPoints: 0,
    weeklyBestRank: 0,
    ticketBestLevel: 0,
    ticketInfiniteBestTime: 0,
    skinsOwned: 0,
    cratesTouched: 0,
    epicPlusOwned: 0,
    fullCrateCount: 0,
    dailyQuestsDone: 0,
    weeklyTop10Count: 0,
    weeklyTop1Count: 0,
    seasonBestTier: 0,
    seasonTierCount: 0,
    calmRunsDone: 0,
    boss1Cleared: false,
    boss2Cleared: false,
    boss3Cleared: false,
    boss4Cleared: false,
    levelBestCleared: 0,
    infBestMs: 0,
    quickRoundsDone: 0,
    duelPowerupsUsed: 0,
    calmRuns: 0,
    weeklyPosts: 0,
    seasonClaims: 0,
    guideDone: 0,
    levelSelectReach: 0,
  };
}

export type BadgePaidMap = Record<string, true>;

/** Validate the append-only paid map: known badge ids with a true value only. */
export function sanitizeBadgePaid(raw: unknown): BadgePaidMap {
  const out: BadgePaidMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === true && isBadgeId(id)) out[id] = true;
  }
  return out;
}

/** Union of paid maps (append-only). */
export function mergeBadgePaid(a: BadgePaidMap, b: BadgePaidMap): BadgePaidMap {
  return { ...a, ...b };
}

export function sameBadgePaid(a: BadgePaidMap, b: BadgePaidMap): boolean {
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  return ak.length === bk.length && ak.every((id) => b[id] === true);
}

/** Wave-4 and wave-5a paid guard: one boolean per wave-4 id (default false) plus paid wave-5a ids. */
export type AchPaidMap = Record<string, boolean>;

export function emptyAchPaid(): AchPaidMap {
  const out: AchPaidMap = {};
  for (const id of WAVE4_BADGE_IDS) out[id] = false;
  return out;
}

/** Validate the paid map: all 25 wave-4 ids present, only stored `true` wave-5a ids kept. */
export function sanitizeAchPaid(raw: unknown): AchPaidMap {
  const out = emptyAchPaid();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  for (const id of WAVE4_BADGE_IDS) out[id] = r[id] === true;
  for (const id of WAVE5_BADGE_IDS) if (r[id] === true) out[id] = true;
  return out;
}

/** OR of paid maps across tabs; every wave-4 id stays present and wave-5a true entries union. */
export function mergeAchPaid(a: AchPaidMap, b: AchPaidMap): AchPaidMap {
  const out = emptyAchPaid();
  for (const id of WAVE4_BADGE_IDS) out[id] = a?.[id] === true || b?.[id] === true;
  for (const id of WAVE5_BADGE_IDS) if (a?.[id] === true || b?.[id] === true) out[id] = true;
  return out;
}

export function sameAchPaid(a: AchPaidMap, b: AchPaidMap): boolean {
  return (
    WAVE4_BADGE_IDS.every((id) => (a?.[id] === true) === (b?.[id] === true)) &&
    WAVE5_BADGE_IDS.every((id) => (a?.[id] === true) === (b?.[id] === true))
  );
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_COUNTER = 1_000_000_000;
const MAX_STAMP = 8_640_000_000_000_000;

function isDateText(value: unknown): value is string {
  return typeof value === 'string' && DATE_RE.test(value);
}

/** Local date key of a day before the given YYYY-MM-DD date. Returns '' for bad input. */
export function previousDateKey(date: string): string {
  if (!isDateText(date)) return '';
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (!Number.isFinite(dt.getTime())) return '';
  dt.setDate(dt.getDate() - 1);
  const month = `${dt.getMonth() + 1}`.padStart(2, '0');
  const day = `${dt.getDate()}`.padStart(2, '0');
  return `${dt.getFullYear()}-${month}-${day}`;
}

function toCount(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_COUNTER, Math.trunc(n)));
}

function toStamp(value: unknown): number {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_STAMP, Math.trunc(n));
}

function dateFromStamp(at: number): string {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return '';
  const month = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export function sortBadges(list: readonly BadgeRecord[]): BadgeRecord[] {
  return list.slice().sort((a, b) => (BADGE_ORDER.get(a.id) ?? 0) - (BADGE_ORDER.get(b.id) ?? 0));
}

/** Validate a stored badge list: known ids only, one record per id, earliest unlock kept. */
export function sanitizeBadges(raw: unknown): BadgeRecord[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<BadgeId, BadgeRecord>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    if (!isBadgeId(r.id)) continue;
    const at = toStamp(r.at);
    const date = isDateText(r.date) ? r.date : at > 0 ? dateFromStamp(at) : '';
    if (at <= 0 && date === '') continue;
    const next: BadgeRecord = { id: r.id, at, date };
    const prev = byId.get(r.id);
    if (!prev || next.at < prev.at || (prev.at === 0 && next.at > 0)) byId.set(r.id, next);
  }
  return sortBadges(Array.from(byId.values()));
}

/** Validate stored lifetime counters. Missing fields become 0 (or '' for dates). */
export function sanitizeStats(raw: unknown, dailyStreak = 0): SaveStats {
  const base = emptyStats();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...base, streakBest: toCount(dailyStreak) };
  }
  const r = raw as Record<string, unknown>;
  const matches = toCount(r.matches);
  const wins = Math.min(matches, toCount(r.wins));
  return {
    runs: toCount(r.runs),
    streak: toCount(r.streak),
    bestStreak: Math.max(toCount(r.bestStreak), toCount(r.streak)),
    lastPlayDate: isDateText(r.lastPlayDate) ? r.lastPlayDate : '',
    matches,
    wins,
    sparksEarned: toCount(r.sparksEarned),
    bestScore: toCount(r.bestScore),
    dailyDaysClaimed: toCount(r.dailyDaysClaimed),
    lastDailyClaimDay: isDateText(r.lastDailyClaimDay) ? r.lastDailyClaimDay : '',
    streakBest: Math.max(toCount(r.streakBest), toCount(dailyStreak)),
    flawlessClears: toCount(r.flawlessClears),
    revivesUsed: toCount(r.revivesUsed),
    quickWins: Math.max(wins, toCount(r.quickWins)),
    infiniteBestTime: toCount(r.infiniteBestTime),
    ticketRuns: toCount(r.ticketRuns),
    hazardsDodged: toCount(r.hazardsDodged),
    bestCombo: toCount(r.bestCombo),
    cratesOpened: toCount(r.cratesOpened),
    duelsFinished: toCount(r.duelsFinished),
    seasonBestPoints: toCount(r.seasonBestPoints),
    weeklyBestRank: toCount(r.weeklyBestRank),
    ticketBestLevel: toCount(r.ticketBestLevel),
    ticketInfiniteBestTime: toCount(r.ticketInfiniteBestTime),
    skinsOwned: toCount(r.skinsOwned),
    cratesTouched: toCount(r.cratesTouched),
    epicPlusOwned: toCount(r.epicPlusOwned),
    fullCrateCount: toCount(r.fullCrateCount),
    dailyQuestsDone: toCount(r.dailyQuestsDone),
    weeklyTop10Count: toCount(r.weeklyTop10Count),
    weeklyTop1Count: toCount(r.weeklyTop1Count),
    seasonBestTier: toCount(r.seasonBestTier),
    seasonTierCount: toCount(r.seasonTierCount),
    calmRunsDone: toCount(r.calmRunsDone),
    calmRuns: toCount(r.calmRuns),
    weeklyPosts: toCount(r.weeklyPosts),
    seasonClaims: toCount(r.seasonClaims),
    guideDone: Math.min(1, toCount(r.guideDone)),
    levelSelectReach: toCount(r.levelSelectReach),
    boss1Cleared: r.boss1Cleared === true,
    boss2Cleared: r.boss2Cleared === true,
    boss3Cleared: r.boss3Cleared === true,
    boss4Cleared: r.boss4Cleared === true,
    levelBestCleared: Math.min(100, toCount(r.levelBestCleared)),
    infBestMs: toCount(r.infBestMs),
    quickRoundsDone: toCount(r.quickRoundsDone),
    duelPowerupsUsed: toCount(r.duelPowerupsUsed),
  };
}

/** Union of two badge lists; an unlock is kept forever and the earliest unlock wins. */
export function mergeBadgeLists(a: readonly BadgeRecord[], b: readonly BadgeRecord[]): BadgeRecord[] {
  const byId = new Map<BadgeId, BadgeRecord>();
  for (const item of [...a, ...b]) {
    const prev = byId.get(item.id);
    if (!prev || item.at < prev.at) byId.set(item.id, { ...item });
  }
  return sortBadges(Array.from(byId.values()));
}

/** Merge lifetime counters across tabs: max for monotonic counters, newest play day for the streak. */
export function mergeStats(a: SaveStats, b: SaveStats): SaveStats {
  const streakSrc =
    b.lastPlayDate > a.lastPlayDate || (b.lastPlayDate === a.lastPlayDate && b.streak > a.streak) ? b : a;
  const matches = Math.max(a.matches, b.matches);
  return {
    runs: Math.max(a.runs, b.runs),
    streak: streakSrc.streak,
    bestStreak: Math.max(a.bestStreak, b.bestStreak),
    lastPlayDate: streakSrc.lastPlayDate,
    matches,
    wins: Math.min(matches, Math.max(a.wins, b.wins)),
    sparksEarned: Math.max(a.sparksEarned, b.sparksEarned),
    bestScore: Math.max(a.bestScore, b.bestScore),
    dailyDaysClaimed: Math.max(a.dailyDaysClaimed, b.dailyDaysClaimed),
    lastDailyClaimDay: a.lastDailyClaimDay >= b.lastDailyClaimDay ? a.lastDailyClaimDay : b.lastDailyClaimDay,
    streakBest: Math.max(a.streakBest, b.streakBest),
    flawlessClears: Math.max(a.flawlessClears, b.flawlessClears),
    revivesUsed: Math.max(a.revivesUsed, b.revivesUsed),
    quickWins: Math.min(matches, Math.max(a.quickWins, b.quickWins, a.wins, b.wins)),
    infiniteBestTime: Math.max(a.infiniteBestTime, b.infiniteBestTime),
    ticketRuns: Math.max(a.ticketRuns, b.ticketRuns),
    hazardsDodged: Math.max(a.hazardsDodged, b.hazardsDodged),
    bestCombo: Math.max(a.bestCombo, b.bestCombo),
    cratesOpened: Math.max(a.cratesOpened, b.cratesOpened),
    duelsFinished: Math.max(a.duelsFinished, b.duelsFinished),
    seasonBestPoints: Math.max(a.seasonBestPoints, b.seasonBestPoints),
    weeklyBestRank: bestWeeklyRank(a.weeklyBestRank, b.weeklyBestRank),
    ticketBestLevel: Math.max(a.ticketBestLevel, b.ticketBestLevel),
    ticketInfiniteBestTime: Math.max(a.ticketInfiniteBestTime, b.ticketInfiniteBestTime),
    skinsOwned: Math.max(a.skinsOwned ?? 0, b.skinsOwned ?? 0),
    cratesTouched: Math.max(a.cratesTouched ?? 0, b.cratesTouched ?? 0),
    epicPlusOwned: Math.max(a.epicPlusOwned ?? 0, b.epicPlusOwned ?? 0),
    fullCrateCount: Math.max(a.fullCrateCount ?? 0, b.fullCrateCount ?? 0),
    dailyQuestsDone: Math.max(a.dailyQuestsDone ?? 0, b.dailyQuestsDone ?? 0),
    weeklyTop10Count: Math.max(a.weeklyTop10Count ?? 0, b.weeklyTop10Count ?? 0),
    weeklyTop1Count: Math.max(a.weeklyTop1Count ?? 0, b.weeklyTop1Count ?? 0),
    seasonBestTier: Math.max(a.seasonBestTier ?? 0, b.seasonBestTier ?? 0),
    seasonTierCount: Math.max(a.seasonTierCount ?? 0, b.seasonTierCount ?? 0),
    calmRunsDone: Math.max(a.calmRunsDone ?? 0, b.calmRunsDone ?? 0),
    boss1Cleared: a.boss1Cleared === true || b.boss1Cleared === true,
    boss2Cleared: a.boss2Cleared === true || b.boss2Cleared === true,
    boss3Cleared: a.boss3Cleared === true || b.boss3Cleared === true,
    boss4Cleared: a.boss4Cleared === true || b.boss4Cleared === true,
    levelBestCleared: Math.min(100, Math.max(a.levelBestCleared ?? 0, b.levelBestCleared ?? 0)),
    infBestMs: Math.max(a.infBestMs ?? 0, b.infBestMs ?? 0),
    quickRoundsDone: Math.max(a.quickRoundsDone ?? 0, b.quickRoundsDone ?? 0),
    duelPowerupsUsed: Math.max(a.duelPowerupsUsed ?? 0, b.duelPowerupsUsed ?? 0),
    calmRuns: Math.max(a.calmRuns ?? 0, b.calmRuns ?? 0),
    weeklyPosts: Math.max(a.weeklyPosts ?? 0, b.weeklyPosts ?? 0),
    seasonClaims: Math.max(a.seasonClaims ?? 0, b.seasonClaims ?? 0),
    guideDone: Math.max(a.guideDone ?? 0, b.guideDone ?? 0),
    levelSelectReach: Math.max(a.levelSelectReach ?? 0, b.levelSelectReach ?? 0),
  };
}

/** Lower is better for a board rank; 0 means no rank yet. */
function bestWeeklyRank(a: number, b: number): number {
  if (a > 0 && b > 0) return Math.min(a, b);
  return a > 0 ? a : b;
}

export function sameBadges(a: readonly BadgeRecord[], b: readonly BadgeRecord[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id || a[i].at !== b[i].at || a[i].date !== b[i].date) return false;
  }
  return true;
}

export function sameStats(a: SaveStats, b: SaveStats): boolean {
  return (
    a.runs === b.runs &&
    a.streak === b.streak &&
    a.bestStreak === b.bestStreak &&
    a.lastPlayDate === b.lastPlayDate &&
    a.matches === b.matches &&
    a.wins === b.wins &&
    a.sparksEarned === b.sparksEarned &&
    a.bestScore === b.bestScore &&
    a.dailyDaysClaimed === b.dailyDaysClaimed &&
    a.lastDailyClaimDay === b.lastDailyClaimDay &&
    a.streakBest === b.streakBest &&
    a.flawlessClears === b.flawlessClears &&
    a.revivesUsed === b.revivesUsed &&
    a.quickWins === b.quickWins &&
    a.infiniteBestTime === b.infiniteBestTime &&
    a.ticketRuns === b.ticketRuns &&
    a.hazardsDodged === b.hazardsDodged &&
    a.bestCombo === b.bestCombo &&
    a.cratesOpened === b.cratesOpened &&
    a.duelsFinished === b.duelsFinished &&
    a.seasonBestPoints === b.seasonBestPoints &&
    a.weeklyBestRank === b.weeklyBestRank &&
    a.ticketBestLevel === b.ticketBestLevel &&
    a.ticketInfiniteBestTime === b.ticketInfiniteBestTime &&
    (a.skinsOwned ?? 0) === (b.skinsOwned ?? 0) &&
    (a.cratesTouched ?? 0) === (b.cratesTouched ?? 0) &&
    (a.epicPlusOwned ?? 0) === (b.epicPlusOwned ?? 0) &&
    (a.fullCrateCount ?? 0) === (b.fullCrateCount ?? 0) &&
    (a.dailyQuestsDone ?? 0) === (b.dailyQuestsDone ?? 0) &&
    (a.weeklyTop10Count ?? 0) === (b.weeklyTop10Count ?? 0) &&
    (a.weeklyTop1Count ?? 0) === (b.weeklyTop1Count ?? 0) &&
    (a.seasonBestTier ?? 0) === (b.seasonBestTier ?? 0) &&
    (a.seasonTierCount ?? 0) === (b.seasonTierCount ?? 0) &&
    (a.calmRunsDone ?? 0) === (b.calmRunsDone ?? 0) &&
    (a.boss1Cleared === true) === (b.boss1Cleared === true) &&
    (a.boss2Cleared === true) === (b.boss2Cleared === true) &&
    (a.boss3Cleared === true) === (b.boss3Cleared === true) &&
    (a.boss4Cleared === true) === (b.boss4Cleared === true) &&
    (a.levelBestCleared ?? 0) === (b.levelBestCleared ?? 0) &&
    (a.infBestMs ?? 0) === (b.infBestMs ?? 0) &&
    (a.quickRoundsDone ?? 0) === (b.quickRoundsDone ?? 0) &&
    (a.duelPowerupsUsed ?? 0) === (b.duelPowerupsUsed ?? 0) &&
    (a.calmRuns ?? 0) === (b.calmRuns ?? 0) &&
    (a.weeklyPosts ?? 0) === (b.weeklyPosts ?? 0) &&
    (a.seasonClaims ?? 0) === (b.seasonClaims ?? 0) &&
    (a.guideDone ?? 0) === (b.guideDone ?? 0) &&
    (a.levelSelectReach ?? 0) === (b.levelSelectReach ?? 0)
  );
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export interface BadgeProgress {
  value: number;
  target: number;
  /** Short progress line for wave-3 counters ("Best {n}" / "{n}"). */
  label?: string;
}

/** Live boss levels, read from the single boss map on the level table. */
export function bossLevelIds(): number[] {
  const out: number[] = [];
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const def = LEVELS_TABLE[level - 1] ?? getLevel(level);
    if (def?.bossSlot) out.push(level);
  }
  return out;
}

/** Live Season Track tier points (6 tiers on the live season branch). */
export const SEASON_TRACK_TIER_POINTS: readonly number[] = Object.freeze([50, 150, 300, 600, 1000, 1600]);
export const SEASON_TRACK_TIER_COUNT = SEASON_TRACK_TIER_POINTS.length;

/** Tier number reached from real season points only (0..live tier count). */
export function seasonTierForPoints(pointsRaw: number): number {
  const points = Number.isFinite(pointsRaw) ? Math.max(0, pointsRaw) : 0;
  let tier = 0;
  for (const threshold of SEASON_TRACK_TIER_POINTS) {
    if (points >= threshold) tier++;
  }
  return tier;
}

/** Safe numeric read of a wave-4 counter (missing/invalid reads as 0). */
function statNum(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function statBool(value: unknown): boolean {
  return value === true;
}

function w4Progress(id: BadgeId, valueRaw: number, targetRaw: number, unit = ''): BadgeProgress {
  const target = Math.max(1, Math.floor(targetRaw));
  const value = Math.max(0, Math.min(target, Math.floor(Number.isFinite(valueRaw) ? valueRaw : 0)));
  const def = BADGE_INDEX.get(id);
  const text = `${value} / ${target}${unit}`;
  const template = def?.progressBest ? t('ach.prog.best') : t('ach.prog');
  return { value, target, label: template.replace('{n}', text) };
}

interface CrateInfo {
  id: string;
  total: number;
  owned: number;
}

function crateInfo(owned: ReadonlySet<string>): CrateInfo[] {
  const out: CrateInfo[] = [];
  for (const [id, entries] of Object.entries(CRATE_LOOT_CATALOGUES)) {
    if (!entries || entries.length === 0) continue;
    let have = 0;
    for (const entry of entries) if (owned.has(entry.id)) have++;
    out.push({ id, total: entries.length, owned: have });
  }
  return out;
}

function secretInfo(owned: ReadonlySet<string>): { total: number; owned: number } {
  let total = 0;
  let have = 0;
  for (const entries of Object.values(CRATE_LOOT_CATALOGUES)) {
    for (const entry of entries) {
      if (entry.tier !== 'secret') continue;
      total++;
      if (owned.has(entry.id)) have++;
    }
  }
  return { total, owned: have };
}

function levelCleared(campaign: CampaignState | null, level: number): boolean {
  return campaign?.levels[String(level)]?.cleared === true;
}

/** Owned skins: a fresh save that only has the starter shows 0. */
function ownedSkinCount(save: SaveState): number {
  const seen = new Set<string>();
  for (const id of save.owned) if (isSkinId(id)) seen.add(id);
  if (seen.size === 0) return 0;
  if (seen.size === 1 && seen.has(STARTER_SKIN_ID)) return 0;
  return seen.size;
}

function fullCrateCount(owned: ReadonlySet<string>): number {
  return crateInfo(owned).filter((c) => c.total > 0 && c.owned >= c.total).length;
}

function clearedLevelReach(campaign: CampaignState | null): number {
  if (!campaign) return 0;
  let best = 0;
  for (const [key, prog] of Object.entries(campaign.levels)) {
    if (!prog?.cleared) continue;
    const level = Number(key);
    if (Number.isFinite(level) && level > best) best = level;
  }
  return best > 0 ? best + 1 : 0;
}

/** Live wave 5a counter value (never stored for collection counters). */
export function badgeCounterValue(id: BadgeId, save: SaveState, campaign: CampaignState | null): number {
  const owned = new Set(save.owned);
  const stats = save.stats;
  switch (id) {
    case 'w5_col1':
    case 'w5_col110':
      return ownedSkinCount(save);
    case 'w5_colcrate':
      return fullCrateCount(owned);
    case 'w5_dup1':
    case 'w5_dup50':
      return Math.max(0, Math.trunc(save.dupCount ?? 0));
    case 'w5_wk1':
    case 'w5_wk8':
      return Math.max(0, Math.trunc(stats.weeklyPosts ?? 0));
    case 'w5_s1':
    case 'w5_s6':
      return Math.max(0, Math.trunc(stats.seasonClaims ?? 0));
    case 'w5_c1':
    case 'w5_c10':
    case 'w5_c50':
      return Math.max(0, Math.trunc(stats.calmRuns ?? 0));
    case 'w5_g1':
      return Math.max(0, Math.trunc(stats.guideDone ?? 0));
    case 'w5_lv70':
      return Math.max(Math.trunc(stats.levelSelectReach ?? 0), clearedLevelReach(campaign));
    case 'w5_q1':
      return readWave5bBadgeCounter('nd.st.qDays');
    case 'w5_q7':
    case 'w5_q30':
      return readWave5bBadgeCounter('nd.st.qBest');
    case 'w5_p1':
      return readWave5bBadgeCounter('nd.st.pracRuns');
    case 'w5_p5':
      return readWave5bBadgeCounter('nd.st.pracBosses');
    case 'w5_sh1':
    case 'w5_sh10':
      return readWave5bBadgeCounter('nd.st.shares');
    case 'w5_lv10':
      return readWave5bBadgeCounter('nd.st.lvReplay');
    case 'w5_inf1':
    case 'w5_inf10':
      return readWave5bBadgeCounter('nd.st.modRuns');
    case 'w5_s2':
      return Math.max(readWave5bBadgeCounter('nd.st.seasons'), save.season.id >= 2 ? 2 : 0);
    case 'season2_deep_tide':
      return save.season.id === 2 && save.season.claimed.includes(1600) ? 1 : 0;
    default:
      return 0;
  }
}

/** Unique days where all 3 daily quests were claimed (stored Daily Hub claims only). */
export function allQuestDays(save: Pick<SaveState, 'dailyHub'>): number {
  const claims = save.dailyHub?.claims;
  if (!Array.isArray(claims) || claims.length === 0) return 0;
  const quests = new Set<string>(DAILY_HUB_QUEST_IDS);
  const byDate = new Map<string, Set<string>>();
  for (const claim of claims) {
    if (!quests.has(claim.id)) continue;
    let set = byDate.get(claim.date);
    if (!set) {
      set = new Set<string>();
      byDate.set(claim.date, set);
    }
    set.add(claim.id);
  }
  let days = 0;
  for (const set of byDate.values()) if (set.size === quests.size) days++;
  return days;
}

/**
 * Wave-3 campaign stars: sum of best stars per cleared/stars level, 3 per level,
 * capped at 210 (70 levels x 3). Reads any valid level key 1..100 so the
 * 70-level table and a test campaign both count; never exceeds 210.
 */
export function wave3CampaignStars(campaign: CampaignState | null): number {
  if (!campaign || !campaign.levels) return 0;
  let stars = 0;
  for (const [key, prog] of Object.entries(campaign.levels)) {
    const level = Number(key);
    if (!Number.isInteger(level) || level < 1 || level > 100) continue;
    const s = Number(prog?.stars ?? 0);
    if (!Number.isFinite(s) || s <= 0) continue;
    stars += Math.min(3, Math.floor(s));
  }
  return Math.min(210, stars);
}

/** Short wave-3 progress line: "Best {n}" for max counters, "{n}" for counts. */
function w3Progress(id: BadgeId, value: number, target: number, unit = ''): BadgeProgress {
  const v = Math.max(0, Math.min(target, Math.floor(value)));
  const def = BADGE_INDEX.get(id);
  const text = `${v} / ${target}${unit}`;
  const template = def?.progressBest ? t('ach.prog.best') : t('ach.prog');
  return { value: v, target, label: template.replace('{n}', text) };
}

/**
 * Progress for countable badges. Returns null for simple yes/no badges.
 * Countable badges show a bar and "value / target" on the wall and in the popup.
 */
export function badgeProgress(id: BadgeId, save: SaveState, campaign: CampaignState | null): BadgeProgress | null {
  const stats = save.stats;
  const owned = new Set(save.owned);
  const ownedCount = Math.min(120, owned.size);
  const campaignSummary = campaign ? summarizeCampaign(campaign) : { cleared: 0, stars: 0 };
  const quickWins = Math.max(stats.wins, stats.quickWins);
  switch (id) {
    case 'ach_col_25':
      return { value: Math.min(ownedCount, 25), target: 25 };
    case 'ach_col_50':
      return { value: Math.min(ownedCount, 50), target: 50 };
    case 'ach_col_75':
      return { value: Math.min(ownedCount, 75), target: 75 };
    case 'ach_col_100':
      return { value: Math.min(ownedCount, 100), target: 100 };
    case 'ach_col_120':
      return { value: Math.min(ownedCount, 120), target: 120 };
    case 'ach_camp_20':
      return { value: Math.min(campaignSummary.cleared, 20), target: 20 };
    case 'ach_camp_40':
      return { value: Math.min(campaignSummary.cleared, 40), target: 40 };
    case 'ach_camp_60':
      return { value: Math.min(campaignSummary.cleared, 60), target: 60 };
    case 'ach_stars_90':
      return { value: Math.min(campaignSummary.stars, 90), target: 90 };
    case 'ach_stars_180':
      return { value: Math.min(campaignSummary.stars, 180), target: 180 };
    case 'ach_daily_1':
      return { value: Math.min(stats.dailyDaysClaimed, 1), target: 1 };
    case 'ach_daily_7':
      return { value: Math.min(stats.dailyDaysClaimed, 7), target: 7 };
    case 'ach_daily_30':
      return { value: Math.min(stats.dailyDaysClaimed, 30), target: 30 };
    case 'ach_streak_30':
      return { value: Math.min(stats.streakBest, 30), target: 30 };
    case 'ach_score_1k':
      return { value: Math.min(stats.bestScore, 1000), target: 1000 };
    case 'ach_score_5k':
      return { value: Math.min(stats.bestScore, 5000), target: 5000 };
    case 'ach_score_10k':
      return { value: Math.min(stats.bestScore, 10000), target: 10000 };
    case 'ach_score_25k':
      return { value: Math.min(stats.bestScore, 25000), target: 25000 };
    case 'ach_clean_10':
      return { value: Math.min(stats.flawlessClears, 10), target: 10 };
    case 'ach_revive_10':
      return { value: Math.min(stats.revivesUsed, 10), target: 10 };
    case 'ach_quick_10':
      return { value: Math.min(quickWins, 10), target: 10 };
    case 'ach_inf_300':
      return { value: Math.min(stats.infiniteBestTime, 300), target: 300 };
    case 'ach_ticket_5':
      return { value: Math.min(stats.ticketRuns, 5), target: 5 };
    case 'ach_glow800':
      return w3Progress('ach_glow800', stats.hazardsDodged, 800);
    case 'ach_glow10000':
      return w3Progress('ach_glow10000', stats.hazardsDodged, 10000);
    case 'ach_run3min':
      return w3Progress('ach_run3min', stats.infiniteBestTime, 180, ' s');
    case 'ach_run10min':
      return w3Progress('ach_run10min', stats.ticketInfiniteBestTime, 600, ' s');
    case 'ach_star15':
      return w3Progress('ach_star15', wave3CampaignStars(campaign), 15);
    case 'ach_star210':
      return w3Progress('ach_star210', wave3CampaignStars(campaign), 210);
    case 'ach_combo50':
      return w3Progress('ach_combo50', stats.bestCombo, 50);
    case 'ach_revive1':
      return w3Progress('ach_revive1', stats.revivesUsed, 1);
    case 'ach_crate5':
      return w3Progress('ach_crate5', stats.cratesOpened, 5);
    case 'ach_questall':
      return w3Progress('ach_questall', allQuestDays(save), 1);
    case 'ach_allquest30':
      return w3Progress('ach_allquest30', allQuestDays(save), 30, ' days');
    case 'ach_streak7':
      return w3Progress('ach_streak7', stats.streakBest, 7, ' days');
    case 'ach_streak28':
      return w3Progress('ach_streak28', stats.streakBest, 28, ' days');
    case 'ach_duel5':
      return w3Progress('ach_duel5', stats.duelsFinished, 5);
    case 'ach_lvl65':
      return w3Progress('ach_lvl65', stats.ticketBestLevel, 65);
    case 'ach_lvl70':
      return w3Progress('ach_lvl70', stats.ticketBestLevel, 70);
    case 'ach_lvl100':
      return w3Progress('ach_lvl100', stats.ticketBestLevel, 100);
    case 'ach_skins30':
      return w3Progress('ach_skins30', owned.size, 30);
    case 'ach_skins60':
      return w3Progress('ach_skins60', owned.size, 60);
    case 'ach_season5':
      return w3Progress('ach_season5', stats.seasonBestPoints, 300);
    case 'w4_skins_25':
      return w4Progress('w4_skins_25', statNum(stats.skinsOwned), 25);
    case 'w4_skins_75':
      return w4Progress('w4_skins_75', statNum(stats.skinsOwned), 75);
    case 'w4_crates_20':
      return w4Progress('w4_crates_20', statNum(stats.cratesTouched), 20);
    case 'w4_epic_10':
      return w4Progress('w4_epic_10', statNum(stats.epicPlusOwned), 10);
    case 'w4_crate_full':
      return w4Progress('w4_crate_full', statNum(stats.fullCrateCount), 1);
    case 'w4_daily_25':
      return w4Progress('w4_daily_25', statNum(stats.dailyQuestsDone), 25);
    case 'w4_daily_100':
      return w4Progress('w4_daily_100', statNum(stats.dailyQuestsDone), 100);
    case 'w4_week_top10':
      return w4Progress('w4_week_top10', statNum(stats.weeklyTop10Count), 1);
    case 'w4_week_top1':
      return w4Progress('w4_week_top1', statNum(stats.weeklyTop1Count), 1);
    case 'w4_season_10':
      return w4Progress('w4_season_10', statNum(stats.seasonBestTier), 10);
    case 'w4_season_top': {
      const tierCount = statNum(stats.seasonTierCount) > 0 ? statNum(stats.seasonTierCount) : SEASON_TRACK_TIER_COUNT;
      return w4Progress('w4_season_top', statNum(stats.seasonBestTier), tierCount);
    }
    case 'w4_calm_10':
      return w4Progress('w4_calm_10', statNum(stats.calmRunsDone), 10);
    case 'w4_calm_50':
      return w4Progress('w4_calm_50', statNum(stats.calmRunsDone), 50);
    case 'w4_boss1':
      return w4Progress('w4_boss1', statBool(stats.boss1Cleared) ? 1 : 0, 1);
    case 'w4_boss2':
      return w4Progress('w4_boss2', statBool(stats.boss2Cleared) ? 1 : 0, 1);
    case 'w4_boss3':
      return w4Progress('w4_boss3', statBool(stats.boss3Cleared) ? 1 : 0, 1);
    case 'w4_boss4':
      return w4Progress('w4_boss4', statBool(stats.boss4Cleared) ? 1 : 0, 1);
    case 'w4_level_65':
      return w4Progress('w4_level_65', statNum(stats.levelBestCleared), 65);
    case 'w4_level_70':
      return w4Progress('w4_level_70', statNum(stats.levelBestCleared), 70);
    case 'w4_inf_60':
      return w4Progress('w4_inf_60', statNum(stats.infBestMs), 60000, ' ms');
    case 'w4_inf_150':
      return w4Progress('w4_inf_150', statNum(stats.infBestMs), 150000, ' ms');
    case 'w4_quick_5':
      return w4Progress('w4_quick_5', statNum(stats.quickRoundsDone), 5);
    case 'w4_quick_25':
      return w4Progress('w4_quick_25', statNum(stats.quickRoundsDone), 25);
    case 'w4_duel_power_10':
      return w4Progress('w4_duel_power_10', statNum(stats.duelPowerupsUsed), 10);
    case 'w4_duel_power_50':
      return w4Progress('w4_duel_power_50', statNum(stats.duelPowerupsUsed), 50);
    case 'ach_week100': {
      const rank = stats.weeklyBestRank;
      const value = rank >= 1 ? Math.max(0, Math.min(100, 101 - rank)) : 0;
      const template = rank >= 1 ? t('ach.prog.best') : t('ach.prog');
      const text = rank >= 1 ? `#${rank}` : '0 / 100';
      return { value, target: 100, label: template.replace('{n}', text) };
    }
    case 'boss_clears': {
      const bosses = bossLevelIds();
      return { value: bosses.filter((level) => levelCleared(campaign, level)).length, target: Math.max(1, bosses.length) };
    }
    case 'crate_complete': {
      const crates = crateInfo(owned);
      if (crates.length === 0) return null;
      // Best crate: highest owned count, then the smallest crate to finish.
      let best = crates[0];
      for (const c of crates) {
        if (c.owned > best.owned || (c.owned === best.owned && c.total - c.owned < best.total - best.owned)) best = c;
      }
      return { value: Math.min(best.owned, best.total), target: best.total };
    }
    case 'three_secrets': {
      const secrets = secretInfo(owned);
      return { value: Math.min(secrets.owned, 3), target: 3 };
    }
    case 'all_crates': {
      const crates = crateInfo(owned);
      if (crates.length === 0) return null;
      return {
        value: crates.reduce((sum, c) => sum + Math.min(c.owned, c.total), 0),
        target: crates.reduce((sum, c) => sum + c.total, 0),
      };
    }
    case 'streak_3':
      return { value: Math.min(stats.bestStreak, 3), target: 3 };
    case 'streak_7':
      return { value: Math.min(stats.bestStreak, 7), target: 7 };
    case 'streak_30':
      return { value: Math.min(stats.bestStreak, 30), target: 30 };
    case 'runs_10':
      return { value: Math.min(stats.runs, 10), target: 10 };
    case 'runs_100':
      return { value: Math.min(stats.runs, 100), target: 100 };
    case 'wins_10':
      return { value: Math.min(stats.wins, 10), target: 10 };
    case 'sparks_10k':
      return { value: Math.min(stats.sparksEarned, 10_000), target: 10_000 };
    case 'w5_col1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_col110':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 110), target: 110 };
    case 'w5_colcrate':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_dup1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_dup50':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 50), target: 50 };
    case 'w5_wk1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_wk8':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 8), target: 8 };
    case 'w5_s1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_s6':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 6), target: 6 };
    case 'w5_c1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_c10':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 10), target: 10 };
    case 'w5_c50':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 50), target: 50 };
    case 'w5_g1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_lv70':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 70), target: 70 };
    case 'w5_q1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_q7':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 7), target: 7 };
    case 'w5_q30':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 30), target: 30 };
    case 'w5_p1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_p5':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 5), target: 5 };
    case 'w5_sh1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_sh10':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 10), target: 10 };
    case 'w5_lv10':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 10), target: 10 };
    case 'w5_inf1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_inf10':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 10), target: 10 };
    case 'w5_s2':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 2), target: 2 };
    case 'season2_deep_tide':
      return { value: badgeCounterValue(id, save, campaign), target: 1 };
    default:
      return null;
  }
}

/** True when the badge rule is met right now by the save (and campaign, for level rules). */
export function badgeRuleMet(id: BadgeId, save: SaveState, campaign: CampaignState | null): boolean {
  const owned = new Set(save.owned);
  const ownedCount = Math.min(120, owned.size);
  const campaignSummary = campaign ? summarizeCampaign(campaign) : { cleared: 0, stars: 0 };
  const quickWins = Math.max(save.stats.wins, save.stats.quickWins);
  switch (id) {
    case 'ach_col_25':
      return ownedCount >= 25;
    case 'ach_col_50':
      return ownedCount >= 50;
    case 'ach_col_75':
      return ownedCount >= 75;
    case 'ach_col_100':
      return ownedCount >= 100;
    case 'ach_col_120':
      return ownedCount >= 120;
    case 'ach_camp_20':
      return campaignSummary.cleared >= 20;
    case 'ach_camp_40':
      return campaignSummary.cleared >= 40;
    case 'ach_camp_60':
      return campaignSummary.cleared >= 60;
    case 'ach_stars_90':
      return campaignSummary.stars >= 90;
    case 'ach_stars_180':
      return campaignSummary.stars >= 180;
    case 'ach_daily_1':
      return save.stats.dailyDaysClaimed >= 1;
    case 'ach_daily_7':
      return save.stats.dailyDaysClaimed >= 7;
    case 'ach_daily_30':
      return save.stats.dailyDaysClaimed >= 30;
    case 'ach_streak_30':
      return save.stats.streakBest >= 30;
    case 'ach_score_1k':
      return save.stats.bestScore >= 1000;
    case 'ach_score_5k':
      return save.stats.bestScore >= 5000;
    case 'ach_score_10k':
      return save.stats.bestScore >= 10000;
    case 'ach_score_25k':
      return save.stats.bestScore >= 25000;
    case 'ach_clean_10':
      return save.stats.flawlessClears >= 10;
    case 'ach_revive_10':
      return save.stats.revivesUsed >= 10;
    case 'ach_quick_10':
      return quickWins >= 10;
    case 'ach_inf_300':
      return save.stats.infiniteBestTime >= 300;
    case 'ach_ticket_5':
      return save.stats.ticketRuns >= 5;
    case 'ach_glow800':
      return save.stats.hazardsDodged >= 800;
    case 'ach_glow10000':
      return save.stats.hazardsDodged >= 10000;
    case 'ach_run3min':
      return save.stats.infiniteBestTime >= 180;
    case 'ach_run10min':
      return save.stats.ticketInfiniteBestTime >= 600;
    case 'ach_star15':
      return wave3CampaignStars(campaign) >= 15;
    case 'ach_star210':
      return wave3CampaignStars(campaign) >= 210;
    case 'ach_combo50':
      return save.stats.bestCombo >= 50;
    case 'ach_revive1':
      return save.stats.revivesUsed >= 1;
    case 'ach_crate5':
      return save.stats.cratesOpened >= 5;
    case 'ach_questall':
      return allQuestDays(save) >= 1;
    case 'ach_allquest30':
      return allQuestDays(save) >= 30;
    case 'ach_streak7':
      return save.stats.streakBest >= 7;
    case 'ach_streak28':
      return save.stats.streakBest >= 28;
    case 'ach_duel5':
      return save.stats.duelsFinished >= 5;
    case 'ach_lvl65':
      return save.stats.ticketBestLevel >= 65;
    case 'ach_lvl70':
      return save.stats.ticketBestLevel >= 70;
    case 'ach_lvl100':
      return save.stats.ticketBestLevel >= 100;
    case 'ach_skins30':
      return owned.size >= 30;
    case 'ach_skins60':
      return owned.size >= 60;
    case 'ach_season5':
      return save.stats.seasonBestPoints >= 300;
    case 'ach_week100':
      return save.stats.weeklyBestRank >= 1 && save.stats.weeklyBestRank <= 100;
    case 'w4_skins_25':
      return statNum(save.stats.skinsOwned) >= 25;
    case 'w4_skins_75':
      return statNum(save.stats.skinsOwned) >= 75;
    case 'w4_crates_20':
      return statNum(save.stats.cratesTouched) >= 20;
    case 'w4_epic_10':
      return statNum(save.stats.epicPlusOwned) >= 10;
    case 'w4_crate_full':
      return statNum(save.stats.fullCrateCount) >= 1;
    case 'w4_daily_25':
      return statNum(save.stats.dailyQuestsDone) >= 25;
    case 'w4_daily_100':
      return statNum(save.stats.dailyQuestsDone) >= 100;
    case 'w4_week_top10':
      return statNum(save.stats.weeklyTop10Count) >= 1;
    case 'w4_week_top1':
      return statNum(save.stats.weeklyTop1Count) >= 1;
    case 'w4_season_10':
      return statNum(save.stats.seasonBestTier) >= 10;
    case 'w4_season_top': {
      const best = statNum(save.stats.seasonBestTier);
      const tierCount = statNum(save.stats.seasonTierCount) > 0 ? statNum(save.stats.seasonTierCount) : SEASON_TRACK_TIER_COUNT;
      return best > 0 && best >= tierCount;
    }
    case 'w4_calm_10':
      return statNum(save.stats.calmRunsDone) >= 10;
    case 'w4_calm_50':
      return statNum(save.stats.calmRunsDone) >= 50;
    case 'w4_boss1':
      return statBool(save.stats.boss1Cleared);
    case 'w4_boss2':
      return statBool(save.stats.boss2Cleared);
    case 'w4_boss3':
      return statBool(save.stats.boss3Cleared);
    case 'w4_boss4':
      return statBool(save.stats.boss4Cleared);
    case 'w4_level_65':
      return statNum(save.stats.levelBestCleared) >= 65;
    case 'w4_level_70':
      return statNum(save.stats.levelBestCleared) >= 70;
    case 'w4_inf_60':
      return statNum(save.stats.infBestMs) >= 60000;
    case 'w4_inf_150':
      return statNum(save.stats.infBestMs) >= 150000;
    case 'w4_quick_5':
      return statNum(save.stats.quickRoundsDone) >= 5;
    case 'w4_quick_25':
      return statNum(save.stats.quickRoundsDone) >= 25;
    case 'w4_duel_power_10':
      return statNum(save.stats.duelPowerupsUsed) >= 10;
    case 'w4_duel_power_50':
      return statNum(save.stats.duelPowerupsUsed) >= 50;
    case 'first_run':
      return save.stats.runs >= 1;
    case 'level_10':
      return levelCleared(campaign, 10);
    case 'level_20':
      return levelCleared(campaign, 20);
    case 'level_30':
      return levelCleared(campaign, 30);
    case 'level_40':
      return levelCleared(campaign, 40);
    case 'level_50':
      return levelCleared(campaign, 50);
    case 'level_60':
      return levelCleared(campaign, 60);
    case 'boss_clears': {
      const bosses = bossLevelIds();
      return bosses.length > 0 && bosses.every((level) => levelCleared(campaign, level));
    }
    case 'first_skin':
      return save.owned.some((skinId) => skinId !== STARTER_SKIN_ID);
    case 'crate_complete':
      return crateInfo(owned).some((c) => c.total > 0 && c.owned >= c.total);
    case 'first_secret':
      return secretInfo(owned).owned >= 1;
    case 'three_secrets':
      return secretInfo(owned).owned >= 3;
    case 'all_crates': {
      const crates = crateInfo(owned);
      return crates.length > 0 && crates.every((c) => c.owned >= c.total);
    }
    case 'streak_3':
      return save.stats.bestStreak >= 3;
    case 'streak_7':
      return save.stats.bestStreak >= 7;
    case 'streak_30':
      return save.stats.bestStreak >= 30;
    case 'runs_10':
      return save.stats.runs >= 10;
    case 'runs_100':
      return save.stats.runs >= 100;
    case 'first_online':
      return save.stats.matches >= 1;
    case 'wins_10':
      return save.stats.wins >= 10;
    case 'sparks_10k':
      return save.stats.sparksEarned >= 10_000;
    case 'w5_col1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_col110':
      return badgeCounterValue(id, save, campaign) >= 110;
    case 'w5_colcrate':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_dup1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_dup50':
      return badgeCounterValue(id, save, campaign) >= 50;
    case 'w5_wk1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_wk8':
      return badgeCounterValue(id, save, campaign) >= 8;
    case 'w5_s1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_s6':
      return badgeCounterValue(id, save, campaign) >= 6;
    case 'w5_c1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_c10':
      return badgeCounterValue(id, save, campaign) >= 10;
    case 'w5_c50':
      return badgeCounterValue(id, save, campaign) >= 50;
    case 'w5_g1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_lv70':
      return badgeCounterValue(id, save, campaign) >= 70;
    case 'w5_q1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_q7':
      return badgeCounterValue(id, save, campaign) >= 7;
    case 'w5_q30':
      return badgeCounterValue(id, save, campaign) >= 30;
    case 'w5_p1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_p5':
      return badgeCounterValue(id, save, campaign) >= 5;
    case 'w5_sh1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_sh10':
      return badgeCounterValue(id, save, campaign) >= 10;
    case 'w5_lv10':
      return badgeCounterValue(id, save, campaign) >= 10;
    case 'w5_inf1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_inf10':
      return badgeCounterValue(id, save, campaign) >= 10;
    case 'w5_s2':
      return badgeCounterValue(id, save, campaign) >= 2;
    case 'season2_deep_tide':
      return save.season.id === 2 && save.season.claimed.includes(1600);
    default:
      return false;
  }
}

/** Ids of all badges whose rule is met right now, earned or not. */
export function earnedBadgeIds(save: SaveState, campaign: CampaignState | null): BadgeId[] {
  return BADGES.filter((def) => !def.claimTap && badgeRuleMet(def.id, save, campaign)).map((def) => def.id);
}

/**
 * Add every badge whose rule is met and that is not in the save yet.
 * Mutates `save.badges` and returns the newly added ids.
 */
export function newlyEarnedBadges(
  save: SaveState,
  campaign: CampaignState | null,
  today: string,
  now: number,
  includeWave2 = true,
): BadgeId[] {
  const have = new Set<string>(save.badges.map((b) => b.id));
  if (!save.badgePaid) save.badgePaid = {};
  const added: BadgeId[] = [];
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  const safeDate = isDateText(today) ? today : dateFromStamp(safeNow);
  for (const def of BADGES) {
    if (def.claimTap) continue;
    // Wave-4 badges pay only through the achPaid-guarded achievement engine.
    if (isWave4BadgeId(def.id)) continue;
    if (!includeWave2 && def.id.startsWith('ach_')) continue;
    if (have.has(def.id) || save.badgePaid[def.id]) continue;
    if (!badgeRuleMet(def.id, save, campaign)) continue;
    save.badges.push({ id: def.id, at: safeNow, date: safeDate });
    save.badgePaid[def.id] = true;
    have.add(def.id);
    added.push(def.id);
  }
  if (added.length > 0) save.badges = sortBadges(save.badges);
  return added;
}

// ---------------------------------------------------------------------------
// Migration / backfill
// ---------------------------------------------------------------------------

function campaignHasRun(campaign: CampaignState | null): boolean {
  if (!campaign) return false;
  if (campaign.daily.length > 0) return true;
  if (Object.keys(campaign.achievements).length > 0) return true;
  for (const prog of Object.values(campaign.levels)) {
    if (prog.cleared || prog.stars > 0 || prog.best > 0) return true;
  }
  return false;
}

/** Longest and trailing runs of consecutive dates in a sorted list of YYYY-MM-DD keys. */
function streakInfo(dates: readonly string[]): { longest: number; trailing: number; last: string } {
  let longest = 0;
  let current = 0;
  let prev = '';
  for (const date of dates) {
    if (prev && previousDateKey(date) === prev) current += 1;
    else current = 1;
    longest = Math.max(longest, current);
    prev = date;
  }
  return { longest, trailing: current, last: prev };
}

/**
 * One-time migration for saves made before the badges wall existed.
 * Awards only what the save already proves:
 *   - first run: best score, any daily date, or any campaign progress/achievement/reward;
 *   - levels and bosses: campaign levels marked cleared;
 *   - collection badges: owned skins against the live crate catalogues;
 *   - day streaks: consecutive dates in the stored daily lists (the save keeps 14 days,
 *     so a 30-day streak cannot be proven and is never granted here);
 *   - runs, 1v1 matches/wins and lifetime SPARKS: not stored before, so only the proven
 *     first run is counted and the rest starts from zero.
 * Never touches SPARKS, SPARKS timestamps, owned skins or any other save value.
 * Sets `badgeMigration = 1` so it runs once only. Returns the newly awarded ids.
 */
export function backfillBadges(save: SaveState, campaign: CampaignState | null, today: string, now: number): BadgeId[] {
  if (save.badgeMigration >= 1) return [];
  const provenRun = save.best > 0 || save.daily.length > 0 || campaignHasRun(campaign);
  if (provenRun && save.stats.runs < 1) save.stats.runs = 1;

  const datesSet = new Set<string>();
  for (const d of save.daily) if (isDateText(d)) datesSet.add(d);
  if (campaign) for (const d of campaign.daily) if (isDateText(d)) datesSet.add(d);
  const info = streakInfo(Array.from(datesSet).sort());
  if (info.longest > save.stats.bestStreak) save.stats.bestStreak = info.longest;
  if (info.last && info.last > save.stats.lastPlayDate) {
    save.stats.lastPlayDate = info.last;
    save.stats.streak = info.trailing;
  }

  save.badgeMigration = 1;
  return newlyEarnedBadges(save, campaign, today, now, false);
}
