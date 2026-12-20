/**
 * The 16 achievements. Ids, names, rules and spark rewards match the spec table exactly;
 * they are stored in `neonDodge.campaign.achievements` as `{ [id]: { at, date } }`.
 */

export type AchievementId =
  | 'first_light'
  | 'clean_exit'
  | 'campaign_10'
  | 'halfway'
  | 'gauntlet_runner'
  | 'redline'
  | 'stars_30'
  | 'stars_60'
  | 'perfect_10'
  | 'no_shield'
  | 'star_hunter'
  | 'bombardier'
  | 'ghost_walker'
  | 'marathon'
  | 'redline_diver'
  | 'shard_saver';

export interface AchievementDef {
  id: AchievementId;
  name: string;
  /** Rule text exactly as listed in the spec table. */
  rule: string;
  /** Spark reward paid once through the normal spark path. */
  shards: number;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_light', name: 'First Light', rule: 'clear L1', shards: 10 },
  { id: 'clean_exit', name: 'Clean Exit', rule: '3 stars on any level', shards: 20 },
  { id: 'campaign_10', name: 'Gauntlet Breaker', rule: 'clear L10', shards: 30 },
  { id: 'halfway', name: 'Halfway', rule: 'clear L15', shards: 40 },
  { id: 'gauntlet_runner', name: 'Gauntlet Runner', rule: 'clear L20', shards: 50 },
  { id: 'redline', name: 'Redline', rule: 'clear L30', shards: 100 },
  { id: 'stars_30', name: 'Star Collector', rule: '30 stars', shards: 40 },
  { id: 'stars_60', name: 'Star Master', rule: '60 stars', shards: 80 },
  { id: 'perfect_10', name: 'Perfectionist', rule: '3-star 10 levels', shards: 60 },
  { id: 'no_shield', name: 'Bare Orb', rule: 'clear any level without a shield', shards: 20 },
  { id: 'star_hunter', name: 'Star Hunter', rule: '25 stars in one run', shards: 25 },
  { id: 'bombardier', name: 'Bombardier', rule: '5 hazards with one Bomb', shards: 20 },
  { id: 'ghost_walker', name: 'Ghost Walker', rule: '10 hazards in one Ghost', shards: 20 },
  { id: 'marathon', name: 'Marathon', rule: '240 s in Infinite', shards: 40 },
  { id: 'redline_diver', name: 'Redline Diver', rule: 'reach REDLINE in Infinite', shards: 50 },
  { id: 'shard_saver', name: 'Spark Saver', rule: 'hold 500 SPARKS', shards: 20 },
];

export const ACHIEVEMENT_IDS: readonly AchievementId[] = ACHIEVEMENTS.map((a) => a.id);

const BY_ID = new Map<string, AchievementDef>(ACHIEVEMENTS.map((a) => [a.id, a]));

export function isAchievementId(value: unknown): value is AchievementId {
  return typeof value === 'string' && BY_ID.has(value);
}

export function getAchievement(id: string): AchievementDef | undefined {
  return BY_ID.get(id);
}
