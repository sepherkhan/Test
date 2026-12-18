import { beforeEach, describe, expect, it } from 'vitest';
import { applyCheatCode } from '../src/cheats';
import {
  BADGES,
  BADGE_REWARD_TOTAL,
  WAVE4_BADGE_IDS,
  WAVE4_COUNTER_RULES,
  WAVE4_REWARD_TOTAL,
  bossLevelIds,
  badgeProgress,
  badgeRuleMet,
  emptyStats,
  getBadge,
  isWave4BadgeId,
  seasonTierForPoints,
  WAVE3_BADGE_IDS,
  type BadgeId,
  type SaveStats,
} from '../src/game/badges';
import { CampaignStore } from '../src/game/campaignSave';
import { STORAGE_KEYS } from '../src/game/config';
import { DAILY_HUB_QUEST_IDS } from '../src/game/daily';
import { defaultSave, SAVE_VERSION, SaveStore, sanitizeSave } from '../src/game/save';
import { ALL_SKINS, CRATE_LOOT_CATALOGUES, STARTER_SKIN_ID, getSkin } from '../src/game/skins';
import { t } from '../src/game/strings';

const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const TODAY = '2026-12-16';

/** Wave-4 spec table: id -> [EN name, zh name, tier, reward]. */
const SPEC: Record<string, [string, string, string, number]> = {
  w4_skins_25: ['Skin Starter', '皮肤新手', 'bronze', 30],
  w4_skins_75: ['Skin Shelf', '皮肤展架', 'silver', 50],
  w4_crates_20: ['Crate Hopper', '开箱达人', 'silver', 50],
  w4_epic_10: ['Epic Eye', '史诗之眼', 'silver', 50],
  w4_crate_full: ['Whole Crate', '十全十美', 'gold', 80],
  w4_daily_25: ['Quest Hands', '任务熟手', 'bronze', 30],
  w4_daily_100: ['Quest Star', '任务之星', 'gold', 80],
  w4_week_top10: ['Top Ten', '周榜前十', 'bronze', 30],
  w4_week_top1: ['Week Champion', '周榜第一', 'gold', 100],
  w4_season_10: ['Track Walker', '赛季行者', 'bronze', 30],
  w4_season_top: ['Season Finisher', '赛季毕业', 'gold', 100],
  w4_calm_10: ['Calm Ten', '平静十局', 'bronze', 30],
  w4_calm_50: ['Calm Fifty', '平静五十', 'silver', 50],
  w4_boss1: ['Warden Down', '守卫击破', 'silver', 50],
  w4_boss2: ['Boss Breaker II', '击破二号', 'silver', 50],
  w4_boss3: ['Boss Breaker III', '击破三号', 'silver', 50],
  w4_boss4: ['Boss Breaker IV', '击破四号', 'gold', 80],
  w4_level_65: ['Peak Climber', '登峰者', 'silver', 60],
  w4_level_70: ['Top Floor', '顶层', 'gold', 120],
  w4_inf_60: ['Minute Maker', '六十秒', 'silver', 50],
  w4_inf_150: ['Full Cycle', '完整循环', 'gold', 100],
  w4_quick_5: ['Quick Five', '快赛五局', 'bronze', 30],
  w4_quick_25: ['Quick Regular', '快赛常客', 'silver', 60],
  w4_duel_power_10: ['Power User', '道具能手', 'bronze', 30],
  w4_duel_power_50: ['Power Master', '道具大师', 'silver', 60],
};

function syncedFresh(): SaveStore {
  const save = new SaveStore();
  save.syncBadges(null, TODAY, NOW);
  return save;
}

function wave4Newly(newly: readonly string[] | undefined): string[] {
  return (newly ?? []).filter((id) => isWave4BadgeId(id));
}

function wave4Sparks(newly: readonly string[] | undefined): number {
  return wave4Newly(newly).reduce((sum, id) => sum + (getBadge(id)?.reward ?? 0), 0);
}

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${`${dt.getMonth() + 1}`.padStart(2, '0')}-${`${dt.getDate()}`.padStart(2, '0')}`;
}

function fullStats(patch: Partial<SaveStats> = {}): SaveStats {
  return { ...emptyStats(), ...patch };
}

/** A pre-wave-4 save: old flags done, no achPaid, no wave-4 flag, only the stored counters given. */
function writePreWave4Save(overrides: Record<string, unknown>): void {
  const raw = { ...defaultSave(), v: 1 } as Record<string, unknown>;
  for (const key of ['badges', 'badgePaid', 'achPaid', 'stats', 'badgeWave4Backfill']) delete raw[key];
  window.localStorage.setItem(
    STORAGE_KEYS.save,
    JSON.stringify({
      ...raw,
      badgeMigration: 1,
      badgeAchBackfill: 1,
      badgeWave3Backfill: 1,
      ...overrides,
    }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('W4 count, payout and overlap gates', () => {
  it('ships 25 wave-4 badges: bronze 7 (210), silver 11 (580), gold 7 (660) = 1,450; 115/4,995 total', () => {
    expect(WAVE4_BADGE_IDS).toHaveLength(25);
    expect(WAVE4_BADGE_IDS).toEqual(Object.keys(SPEC));
    const wave4 = BADGES.filter((b) => isWave4BadgeId(b.id));
    expect(wave4).toHaveLength(25);
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(116);
    expect(BADGES).toHaveLength(116);
    expect(BADGE_REWARD_TOTAL).toBe(4995); // live wave 2 (1,030) + wave 3 (1,115) + wave 4 (1,450) + wave 5a (740)
    expect(WAVE4_REWARD_TOTAL).toBe(1450);
    const tiers: Record<string, number> = { bronze: 0, silver: 0, gold: 0 };
    const sums: Record<string, number> = { bronze: 0, silver: 0, gold: 0 };
    for (const [id, [name, nameZh, tier, reward]] of Object.entries(SPEC)) {
      const def = getBadge(id)!;
      expect(def, id).toBeTruthy();
      expect(def.name).toBe(name);
      expect(def.nameZh).toBe(nameZh);
      expect(def.tier).toBe(tier);
      expect(def.reward).toBe(reward);
      expect(def.id.startsWith('w4_')).toBe(true);
      expect(t(`badge.${id}.name`)).toBe(name);
      expect(t(`badge.${id}.name`, 'zh')).toBe(nameZh);
      tiers[tier]++;
      sums[tier] += reward;
    }
    expect(tiers).toEqual({ bronze: 7, silver: 11, gold: 7 });
    expect(sums).toEqual({ bronze: 210, silver: 580, gold: 660 });
    expect(sums.bronze + sums.silver + sums.gold).toBe(1450);
    expect(Object.keys(WAVE4_COUNTER_RULES)).toEqual(WAVE4_BADGE_IDS);
    expect(WAVE4_COUNTER_RULES.w4_season_top).toEqual({ counter: 'seasonBestTier', operator: '>=', threshold: 6 });
  });

  it('has zero overlap with live waves 2 and 3 on id, EN name, zh name and counter+threshold', () => {
    const wave4 = BADGES.filter((b) => isWave4BadgeId(b.id));
    const old = BADGES.filter((b) => !isWave4BadgeId(b.id) && !b.id.startsWith('w5_'));
    const oldIds = new Set(old.map((b) => b.id));
    const oldNames = new Set(old.map((b) => b.name.trim().toLowerCase()));
    const oldNamesZh = new Set(old.map((b) => b.nameZh));
    const oldRules = new Set(old.map((b) => {
      const rule = WAVE4_COUNTER_RULES[b.id];
      return rule ? `${rule.counter}|${rule.operator}|${rule.threshold}` : `badge:${b.id}`;
    }));
    for (const def of wave4) {
      expect(oldIds.has(def.id), def.id).toBe(false);
      expect(oldNames.has(def.name.trim().toLowerCase()), def.id).toBe(false);
      expect(oldNamesZh.has(def.nameZh), def.id).toBe(false);
      const rule = WAVE4_COUNTER_RULES[def.id];
      if (rule) expect(oldRules.has(`${rule.counter}|${rule.operator}|${rule.threshold}`), def.id).toBe(false);
      expect(WAVE3_BADGE_IDS.includes(def.id as BadgeId)).toBe(false);
    }
    // Rules also cover every shipped wave-4 badge.
    for (const id of WAVE4_BADGE_IDS) expect(WAVE4_COUNTER_RULES[id], id).toBeTruthy();
  });

  it('keeps EN and zh names/rules plus general strings, with live zh labels for renamed live features', () => {
    for (const id of WAVE4_BADGE_IDS) {
      const def = getBadge(id)!;
      expect(t(`badge.${id}.rule`)).not.toBe(`badge.${id}.rule`);
      expect(t(`badge.${id}.rule`, 'zh')).not.toBe(`badge.${id}.rule`);
      expect(def.rule).toBe(t(`badge.${id}.rule`));
      expect(def.ruleZh).toBe(t(`badge.${id}.rule`, 'zh'));
      expect(def.rule.length).toBeGreaterThan(0);
      expect(def.ruleZh).toMatch(/[\u4e00-\u9fff]/);
    }
    expect(t('ach.title')).toBe('ACHIEVEMENTS');
    expect(t('ach.title', 'zh')).toBe('成就');
    expect(t('ach.newBadge')).toBe('New badge: {name} · +{n} SPARKS');
    expect(t('ach.reward')).toBe('Reward: {n} SPARKS');
    expect(t('ach.earned')).toBe('Earned');
    expect(t('ach.earned', 'zh')).toBe('已达成');
    expect(t('ach.locked')).toBe('Locked');
    expect(t('ach.locked', 'zh')).toBe('未达成');
    expect(t('ach.fraction')).toBe('{a}/{b}');
    expect(t('ach.backfillSummary')).toBe('Welcome back. {k} new badges. +{n} SPARKS.');
    // Live zh labels: Calm Mode=平静游玩, Quick Match=快速匹配, 周榜, 赛季进度, SPARKS=火花.
    expect(t('badge.w4_calm_10.rule', 'zh')).toContain('平静游玩');
    expect(t('badge.w4_calm_50.rule', 'zh')).toContain('平静游玩');
    expect(t('badge.w4_quick_5.rule', 'zh')).toContain('快速匹配');
    expect(t('badge.w4_quick_25.rule', 'zh')).toContain('快速匹配');
    expect(t('badge.w4_week_top10.rule', 'zh')).toContain('周榜');
    expect(t('badge.w4_week_top1.rule', 'zh')).toContain('周榜');
    expect(t('badge.w4_season_10.rule', 'zh')).toContain('赛季进度');
    expect(t('badge.w4_season_top.rule', 'zh')).toContain('赛季进度');
    expect(t('ach.newBadge', 'zh')).toContain('火花');
    expect(t('ach.backfillSummary', 'zh')).toContain('火花');
  });
});

describe('W4 save shape, defaults and backfill gate', () => {
  it('bumps SAVE_VERSION, defaults every achPaid entry to false, and missing counters to 0/false', () => {
    expect(SAVE_VERSION).toBe(3);
    const fresh = defaultSave();
    expect(fresh.v).toBe(3);
    expect(fresh.achPaid).toEqual(Object.fromEntries(WAVE4_BADGE_IDS.map((id) => [id, false])));
    expect(fresh.stats).toMatchObject({
      skinsOwned: 0, cratesTouched: 0, epicPlusOwned: 0, fullCrateCount: 0,
      dailyQuestsDone: 0, weeklyTop10Count: 0, weeklyTop1Count: 0,
      seasonBestTier: 0, seasonTierCount: 0, calmRunsDone: 0,
      boss1Cleared: false, boss2Cleared: false, boss3Cleared: false, boss4Cleared: false,
      levelBestCleared: 0, infBestMs: 0, quickRoundsDone: 0, duelPowerupsUsed: 0,
    });
    const raw = sanitizeSave({ v: 1, best: 12, sparks: 34, owned: [STARTER_SKIN_ID] });
    expect(raw.v).toBe(3);
    expect(raw.achPaid).toEqual(fresh.achPaid);
    expect(raw.stats.skinsOwned).toBe(0);
    expect(raw.stats.boss1Cleared).toBe(false);
    expect(raw.badgeWave4Backfill).toBe(0);
    // Invalid stored values never become truthy progress.
    const dirty = sanitizeSave({
      v: 1,
      achPaid: { w4_skins_25: 'yes', w4_skins_75: true, rogue: true },
      stats: { skinsOwned: -4, boss1Cleared: 1, infBestMs: 'oops', levelBestCleared: 999 },
    });
    expect(dirty.achPaid.w4_skins_25).toBe(false);
    expect(dirty.achPaid.w4_skins_75).toBe(true);
    expect((dirty.achPaid as Record<string, boolean>).rogue).toBeUndefined();
    expect(dirty.stats.skinsOwned).toBe(0);
    expect(dirty.stats.boss1Cleared).toBe(false);
    expect(dirty.stats.infBestMs).toBe(0);
    expect(dirty.stats.levelBestCleared).toBe(100);
  });

  it('backfills all 25 met badges once for exactly 1,450 SPARKS, sets achPaid and a summary; second load pays 0', () => {
    writePreWave4Save({
      sparks: 500,
      sparksAt: 77,
      stats: fullStats({
        skinsOwned: 75,
        cratesTouched: 20,
        epicPlusOwned: 10,
        fullCrateCount: 1,
        dailyQuestsDone: 100,
        weeklyTop10Count: 1,
        weeklyTop1Count: 1,
        seasonBestTier: 10,
        seasonTierCount: 10,
        calmRunsDone: 50,
        boss1Cleared: true,
        boss2Cleared: true,
        boss3Cleared: true,
        boss4Cleared: true,
        levelBestCleared: 70,
        infBestMs: 150000,
        quickRoundsDone: 25,
        duelPowerupsUsed: 50,
      }),
    });
    const save = new SaveStore();
    expect(save.current.badgeWave4Backfill).toBe(0);
    expect(save.current.sparks).toBe(500);
    const res = save.syncBadges(null, TODAY, NOW);
    expect(wave4Newly(res.newly)).toEqual([...WAVE4_BADGE_IDS]);
    expect(res.sparks).toBe(1450);
    expect(res.backfill).toEqual({ count: 25, sparks: 1450 });
    expect(save.current.sparks).toBe(1950);
    expect(save.current.badgeWave4Backfill).toBe(1);
    for (const id of WAVE4_BADGE_IDS) {
      expect(save.current.achPaid[id], id).toBe(true);
      expect(save.current.badgePaid[id], id).toBe(true);
      expect(save.current.badges.some((b) => b.id === id), id).toBe(true);
    }
    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBe(1950);
    expect(reloaded.syncBadges(null, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
    expect(reloaded.current.sparks).toBe(1950);
    expect(reloaded.current.badges.filter((b) => isWave4BadgeId(b.id))).toHaveLength(25);
  });

  it('with the live 6-tier season track, 24 badges pay 1,420 and tier 10 stays unmet', () => {
    writePreWave4Save({
      sparks: 0,
      stats: fullStats({
        skinsOwned: 75, cratesTouched: 20, epicPlusOwned: 10, fullCrateCount: 1,
        dailyQuestsDone: 100, weeklyTop10Count: 1, weeklyTop1Count: 1,
        seasonBestTier: 6, seasonTierCount: 6, calmRunsDone: 50,
        boss1Cleared: true, boss2Cleared: true, boss3Cleared: true, boss4Cleared: true,
        levelBestCleared: 70, infBestMs: 150000, quickRoundsDone: 25, duelPowerupsUsed: 50,
      }),
    });
    const save = new SaveStore();
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res.sparks).toBe(1420);
    expect(wave4Newly(res.newly)).not.toContain('w4_season_10');
    expect(wave4Newly(res.newly)).toContain('w4_season_top');
    expect(save.current.achPaid.w4_season_10).toBe(false);
    expect(save.current.achPaid.w4_season_top).toBe(true);
    expect(res.backfill).toEqual({ count: 24, sparks: 1420 });
    expect(save.current.sparks).toBeLessThanOrEqual(1450);
  });

  it('missing counters are 0 / false: only a stored met badge pays; unmet pays 0; no summary for zero', () => {
    writePreWave4Save({ sparks: 10, stats: { skinsOwned: 25 } });
    const save = new SaveStore();
    expect(save.current.stats.skinsOwned).toBe(25);
    expect(save.current.stats.dailyQuestsDone).toBe(0);
    const res = save.syncBadges(null, TODAY, NOW);
    expect(wave4Newly(res.newly)).toEqual(['w4_skins_25']);
    expect(res.sparks).toBe(30);
    expect(res.backfill).toEqual({ count: 1, sparks: 30 });
    expect(save.current.sparks).toBe(40);
    expect(save.current.achPaid.w4_skins_25).toBe(true);
    expect(save.current.achPaid.w4_skins_75).toBe(false);

    window.localStorage.clear();
    writePreWave4Save({ sparks: 99, stats: fullStats() });
    const unmet = new SaveStore();
    const zero = unmet.syncBadges(null, TODAY, NOW);
    expect(wave4Newly(zero.newly)).toEqual([]);
    expect(zero.sparks ?? 0).toBe(0);
    expect(zero.backfill).toBeUndefined();
    expect(unmet.current.sparks).toBe(99);
    expect(unmet.current.badgeWave4Backfill).toBe(1);
    for (const id of WAVE4_BADGE_IDS) expect(unmet.current.achPaid[id]).toBe(false);
  });

  it('never reconstructs wave-4 counters from owned skins, campaign history or daily claims', () => {
    writePreWave4Save({
      sparks: 0,
      owned: ALL_SKINS.map((s) => s.id),
      stats: fullStats(),
      dailyHub: {
        claims: Array.from({ length: 30 }, (_, d) =>
          DAILY_HUB_QUEST_IDS.map((id) => ({ id, date: shiftDate('2026-11-01', d), at: 1 + d })),
        ).flat(),
        streak: 30,
        lastStreakDate: '2026-11-30',
        activity: { level: '2026-11-30', crate: '2026-11-30', quick: '2026-11-30' },
      },
    });
    const levels: Record<string, { cleared: boolean; stars: number; best: number }> = {};
    for (let i = 1; i <= 70; i++) levels[String(i)] = { cleared: true, stars: 3, best: 500 };
    const save = new SaveStore();
    const res = save.syncBadges({ version: 1, levels, unlockedCosmetics: [], achievements: {}, daily: [] }, TODAY, NOW);
    expect(wave4Newly(res.newly)).toEqual([]);
    expect(res.backfill).toBeUndefined();
    expect(save.current.sparks).toBe(0);
    expect(save.current.stats.skinsOwned).toBe(0);
    expect(save.current.stats.cratesTouched).toBe(0);
    expect(save.current.stats.fullCrateCount).toBe(0);
    expect(save.current.stats.dailyQuestsDone).toBe(0);
    expect(save.current.stats.levelBestCleared).toBe(0);
    for (const id of WAVE4_BADGE_IDS) expect(save.current.achPaid[id]).toBe(false);
  });

  it('respects the DEV guard: cheated saves never backfill wave-4 badges', () => {
    writePreWave4Save({
      sparks: 0,
      stats: fullStats({
        skinsOwned: 75, cratesTouched: 20, epicPlusOwned: 10, fullCrateCount: 1,
        dailyQuestsDone: 100, weeklyTop10Count: 1, weeklyTop1Count: 1,
        seasonBestTier: 10, seasonTierCount: 10, calmRunsDone: 50,
        boss1Cleared: true, boss2Cleared: true, boss3Cleared: true, boss4Cleared: true,
        levelBestCleared: 70, infBestMs: 150000, quickRoundsDone: 25, duelPowerupsUsed: 50,
      }),
    });
    window.localStorage.setItem('neonDodge.devGuard', '1');
    const save = new SaveStore();
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res).toEqual({ newly: [], changed: false });
    expect(save.current.sparks).toBe(0);
    for (const id of WAVE4_BADGE_IDS) expect(save.current.achPaid[id]).toBe(false);
  });
});

describe('W4 source gate: only real events move counters', () => {
  it('crate opens: only newly claimed unique skins add skinsOwned / cratesTouched / epicPlusOwned / fullCrateCount; duplicates add 0', () => {
    const save = syncedFresh();
    save.mergeWrite({ sparks: 500000 });
    const before = new Set(save.current.owned);
    const first = save.openCrateBox('ocean', 10, 42, undefined);
    if (!first.ok) throw new Error('open failed');
    const added = first.ownedAfter.filter((id) => !before.has(id) && id !== STARTER_SKIN_ID);
    expect(save.current.stats.skinsOwned).toBe(added.length);
    expect(save.current.stats.cratesTouched).toBe(added.length > 0 ? 1 : 0);
    const epic = added.filter((id) => {
      const tier = getSkin(id).collectionTier;
      return tier === 'epic' || tier === 'legendary' || tier === 'secret';
    }).length;
    expect(save.current.stats.epicPlusOwned).toBe(epic);
    expect(save.current.stats.fullCrateCount).toBe(0);

    // Fill one crate: fullCrateCount becomes 1 and Whole Crate pays once.
    let fullPaid = false;
    for (let i = 0; i < 120 && save.current.stats.fullCrateCount === 0; i++) {
      const res = save.openCrateBox('ocean', 10, 1000 + i, undefined);
      if (!res.ok) throw new Error('fill open failed');
      if (wave4Newly(res.newly).includes('w4_crate_full')) fullPaid = true;
    }
    expect(save.current.stats.fullCrateCount).toBe(1);
    expect(fullPaid).toBe(true);
    expect(save.current.achPaid.w4_crate_full).toBe(true);
    const ownedAfterFull = save.current.stats.skinsOwned;
    const touchedAfterFull = save.current.stats.cratesTouched;
    const epicsAfterFull = save.current.stats.epicPlusOwned;
    // Every skin in the crate is owned now; any further open is a duplicate and adds 0.
    for (let i = 0; i < 3; i++) {
      const dup = save.openCrateBox('ocean', 10, 4000 + i, undefined);
      if (!dup.ok) throw new Error('dup open failed');
      expect(wave4Newly(dup.newly)).toEqual([]);
    }
    expect(save.current.stats.skinsOwned).toBe(ownedAfterFull);
    expect(save.current.stats.cratesTouched).toBe(touchedAfterFull);
    expect(save.current.stats.epicPlusOwned).toBe(epicsAfterFull);
    expect(save.current.stats.fullCrateCount).toBe(1);

    // Buying/granting skins is not a crate-open claim and never moves wave-4 crate counters.
    window.localStorage.clear();
    const grantSave = syncedFresh();
    const allExceptStarter = ALL_SKINS.filter((s) => s.id !== STARTER_SKIN_ID).map((s) => s.id);
    grantSave.grantSkins(allExceptStarter, null, TODAY, NOW);
    expect(grantSave.current.stats.skinsOwned).toBe(0);
    expect(grantSave.current.stats.cratesTouched).toBe(0);
    expect(grantSave.current.stats.epicPlusOwned).toBe(0);
    expect(grantSave.current.stats.fullCrateCount).toBe(0);
    expect(grantSave.buySkin(STARTER_SKIN_ID, 0)).toBe(false);
    expect(grantSave.current.stats.skinsOwned).toBe(0);
    for (const crate of Object.keys(CRATE_LOOT_CATALOGUES)) {
      expect(grantSave.current.stats.cratesTouched, crate).toBe(0);
    }
  });

  it('daily quests add 1 on each quest claim only; repeats, free_box and quest_bonus add 0', () => {
    const save = syncedFresh();
    const day = '2026-12-01';
    save.dailyMark('level', day);
    save.dailyMark('quick', day);
    save.dailyMark('crate', day);
    save.dailyClaim('free_box', day, 7, NOW);
    expect(save.current.stats.dailyQuestsDone).toBe(0);
    save.dailyClaim('sparks', day, 1, NOW + 1);
    expect(save.current.stats.dailyQuestsDone).toBe(0);
    save.dailyClaim('quest_level', day, 1, NOW + 2);
    expect(save.current.stats.dailyQuestsDone).toBe(1);
    save.dailyClaim('quest_crate', day, 2, NOW + 3);
    save.dailyClaim('quest_quick', day, 3, NOW + 4);
    expect(save.current.stats.dailyQuestsDone).toBe(3);
    expect(save.dailyClaim('quest_quick', day, 4, NOW + 5).ok).toBe(false);
    save.dailyClaim('quest_bonus', day, 5, NOW + 6);
    expect(save.current.stats.dailyQuestsDone).toBe(3);

    const dailyNewly: string[] = [];
    for (let d = 1; d <= 34; d++) {
      const date = shiftDate('2026-12-02', d - 1);
      save.dailyMark('level', date);
      save.dailyMark('crate', date);
      save.dailyMark('quick', date);
      const r1 = save.dailyClaim('quest_level', date, 1, NOW + 100 + d * 10);
      const r2 = save.dailyClaim('quest_crate', date, 2, NOW + 100 + d * 10 + 1);
      const last = save.dailyClaim('quest_quick', date, 3, NOW + 100 + d * 10 + 2);
      dailyNewly.push(...wave4Newly(r1.newly), ...wave4Newly(r2.newly), ...wave4Newly(last.newly));
    }
    expect(dailyNewly).toContain('w4_daily_25');
    expect(dailyNewly).toContain('w4_daily_100');
    expect(dailyNewly.filter((id) => id === 'w4_daily_25')).toHaveLength(1);
    expect(dailyNewly.filter((id) => id === 'w4_daily_100')).toHaveLength(1);
    expect(save.current.stats.dailyQuestsDone).toBe(105);
    expect(save.current.achPaid.w4_daily_25).toBe(true);
    expect(save.current.achPaid.w4_daily_100).toBe(true);
    const before = save.current.sparks;
    const repeat = save.dailyClaim('quest_level', '2026-12-02', 1, NOW + 9999);
    expect(repeat.ok).toBe(false);
    expect(save.current.sparks).toBe(before);
  });

  it('weekly board: only settled real results count; open, pending, missing and rank 11+ add 0', () => {
    const save = syncedFresh();
    expect(save.noteWeeklyRank(5, null, TODAY, NOW, { open: true })).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.noteWeeklyRank(5, null, TODAY, NOW + 1, { pending: true })).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.stats.weeklyTop10Count).toBe(0);
    expect(save.current.stats.weeklyTop1Count).toBe(0);
    const rank11 = save.noteWeeklyRank(11, null, TODAY, NOW + 2);
    expect(wave4Newly(rank11.newly)).toEqual([]);
    expect(save.current.stats.weeklyTop10Count).toBe(0);

    const top10 = save.noteWeeklyRank(10, null, TODAY, NOW + 3, { settled: true });
    expect(save.current.stats.weeklyTop10Count).toBe(1);
    expect(wave4Newly(top10.newly)).toContain('w4_week_top10');
    expect(wave4Sparks(top10.newly)).toBe(30);
    expect(top10.newly).not.toContain('w4_week_top1');
    const top10Again = save.noteWeeklyRank(4, null, TODAY, NOW + 4);
    expect(save.current.stats.weeklyTop10Count).toBe(2);
    expect(wave4Newly(top10Again.newly)).toEqual([]);
    expect(top10Again.sparks).toBe(0);

    const first = save.noteWeeklySettled(1, null, TODAY, NOW + 5);
    expect(save.current.stats.weeklyTop10Count).toBe(3);
    expect(save.current.stats.weeklyTop1Count).toBe(1);
    expect(wave4Newly(first.newly)).toContain('w4_week_top1');
    expect(wave4Sparks(first.newly)).toBe(100);
    const firstAgain = save.noteWeeklyRank(1, null, TODAY, NOW + 6);
    expect(firstAgain.newly).not.toContain('w4_week_top1');
    expect(wave4Sparks(firstAgain.newly)).toBe(0);
  });

  it('season track: tiers come from real season points only; top tier compares with live seasonTierCount', () => {
    const save = syncedFresh();
    expect(seasonTierForPoints(0)).toBe(0);
    expect(seasonTierForPoints(50)).toBe(1);
    expect(seasonTierForPoints(1600)).toBe(6);
    expect(save.noteSeasonPoints(49, null, TODAY, NOW).sparks).toBe(0);
    expect(save.current.stats.seasonBestTier).toBe(0);
    const tier3 = save.noteSeasonPoints(300, null, TODAY, NOW + 1);
    expect(save.current.stats.seasonBestTier).toBe(3);
    expect(save.current.stats.seasonTierCount).toBe(6);
    expect(tier3.newly).toContain('ach_season5');
    expect(wave4Newly(tier3.newly)).toEqual([]);
    expect(save.current.achPaid.w4_season_top).toBe(false);
    const top = save.noteSeasonPoints(1600, null, TODAY, NOW + 2);
    expect(save.current.stats.seasonBestTier).toBe(6);
    expect(wave4Newly(top.newly)).toEqual(['w4_season_top']);
    expect(wave4Sparks(top.newly)).toBe(100);
    expect(save.noteSeasonPoints(1200, null, TODAY, NOW + 3)).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.achPaid.w4_season_10).toBe(false);
    // The live track has 6 tiers, so tier 10 is not met; a stored tier-10 counter is met.
    expect(badgeRuleMet('w4_season_10', save.current, null)).toBe(false);
    save.mergeWrite({ stats: { ...save.current.stats, seasonBestTier: 10, seasonTierCount: 10 } });
    expect(badgeRuleMet('w4_season_10', save.current, null)).toBe(true);
    expect(badgeRuleMet('w4_season_top', save.current, null)).toBe(true);
  });

  it('calm runs count only finished saved runs with Calm Mode on, and a revived run counts once', () => {
    const save = syncedFresh();
    save.noteRun(TODAY, null, NOW);
    expect(save.current.stats.calmRunsDone).toBe(0);
    save.noteRun(TODAY, null, NOW + 1, { calmPlay: true });
    expect(save.current.stats.calmRunsDone).toBe(1);
    save.noteRun(TODAY, null, NOW + 2, { calmMode: true });
    expect(save.current.stats.calmRunsDone).toBe(2);
    save.noteRun(TODAY, null, NOW + 3, { calm: true });
    expect(save.current.stats.calmRunsDone).toBe(3);

    const first = save.commitRun(100, 0, TODAY, { calmPlay: true, now: NOW + 4 });
    expect(first.calmCounted).toBe(true);
    expect(save.current.stats.calmRunsDone).toBe(4);
    const revived = save.commitRevivedRun(first, 120, 0, TODAY, { calmPlay: true, now: NOW + 5 });
    expect(revived.calmCounted).toBe(true);
    expect(save.current.stats.calmRunsDone).toBe(4);
    save.noteMatch(true, TODAY, null, NOW + 6, { calmPlay: true });
    expect(save.current.stats.calmRunsDone).toBe(5);
    save.noteMatch(true, TODAY, null, NOW + 7, { duel: true, calmPlay: true });
    expect(save.current.stats.calmRunsDone).toBe(6);
    save.completeCampaignFail(null, { calmPlay: true, today: TODAY, now: NOW + 8 });
    expect(save.current.stats.calmRunsDone).toBe(7);
    for (let i = 0; i < 3; i++) save.noteCalmRun(null, TODAY, NOW + 9 + i);
    expect(save.current.stats.calmRunsDone).toBe(10);
    expect(save.current.achPaid.w4_calm_10).toBe(true);
    for (let i = 0; i < 40; i++) {
      const res = save.noteCalmRun(null, TODAY, NOW + 20 + i);
      if (i === 39) {
        expect(wave4Newly(res.newly)).toContain('w4_calm_50');
        expect(wave4Sparks(res.newly)).toBe(50);
      }
    }
    expect(save.current.stats.calmRunsDone).toBe(50);
  });

  it('bosses and campaign levels: real clears set flags and level best; boss 4 uses the explicit defeat hook', () => {
    const save = syncedFresh();
    const campaign = new CampaignStore();
    const bosses = bossLevelIds();
    expect(bosses.length).toBeGreaterThanOrEqual(3);
    const atBoss1 = save.completeCampaignClear(campaign.current, {
      level: bosses[0], countRun: false, today: TODAY, now: NOW,
    });
    expect(save.current.stats.boss1Cleared).toBe(true);
    expect(wave4Newly(atBoss1.newly)).toContain('w4_boss1');
    expect(save.current.stats.boss2Cleared).toBe(false);
    save.completeCampaignClear(campaign.current, { level: bosses[1], countRun: false, today: TODAY, now: NOW + 1 });
    save.completeCampaignClear(campaign.current, { level: bosses[2], countRun: false, today: TODAY, now: NOW + 2 });
    expect(save.current.stats.boss2Cleared).toBe(true);
    expect(save.current.stats.boss3Cleared).toBe(true);
    const boss4 = save.noteBossDefeated(4, null, TODAY, NOW + 3);
    expect(save.current.stats.boss4Cleared).toBe(true);
    expect(wave4Newly(boss4.newly)).toEqual(['w4_boss4']);
    expect(wave4Sparks(boss4.newly)).toBe(80);
    // Repeating a boss clear never pays again.
    expect(save.noteBossDefeated(4, null, TODAY, NOW + 4)).toEqual({ newly: [], sparks: 0, changed: false });
    // Higher clears raise levelBestCleared and pay level 65 then level 70 once each.
    const at65 = save.completeCampaignClear(campaign.current, { level: 65, countRun: false, today: TODAY, now: NOW + 5 });
    expect(save.current.stats.levelBestCleared).toBe(65);
    expect(wave4Newly(at65.newly)).toContain('w4_level_65');
    expect(wave4Newly(at65.newly)).not.toContain('w4_level_70');
    const at70 = save.completeCampaignClear(campaign.current, { level: 70, countRun: false, today: TODAY, now: NOW + 6 });
    expect(save.current.stats.levelBestCleared).toBe(70);
    expect(wave4Newly(at70.newly)).toContain('w4_level_70');
    expect(wave4Sparks(at70.newly)).toBe(120);
    const lower = save.completeCampaignClear(campaign.current, { level: 20, countRun: false, today: TODAY, now: NOW + 7 });
    expect(save.current.stats.levelBestCleared).toBe(70);
    expect(wave4Newly(lower.newly)).toEqual([]);
  });

  it('infinite best ms: written only at run end; checkpoints and lower values do not count', () => {
    const save = syncedFresh();
    save.noteInfiniteTime(120, null, TODAY, NOW);
    expect(save.current.stats.infBestMs).toBe(0);
    expect(save.current.achPaid.w4_inf_60).toBe(false);
    const shortRun = save.commitRun(100, 0, TODAY, { durationMs: 59999, now: NOW + 1 });
    expect(save.current.stats.infBestMs).toBe(59999);
    expect(wave4Newly(shortRun.newly)).toEqual([]);
    const minute = save.commitRun(100, 0, TODAY, { durationMs: 60000, now: NOW + 2 });
    expect(save.current.stats.infBestMs).toBe(60000);
    expect(wave4Newly(minute.newly)).toEqual(['w4_inf_60']);
    expect(wave4Sparks(minute.newly)).toBe(50);
    const lower = save.commitRun(100, 0, TODAY, { durationMs: 30000, now: NOW + 3 });
    expect(save.current.stats.infBestMs).toBe(60000);
    expect(wave4Newly(lower.newly)).toEqual([]);
    const first = save.commitRun(100, 0, TODAY, { durationMs: 100000, now: NOW + 4 });
    const final = save.commitRevivedRun(first, 120, 0, TODAY, { durationMs: 150000, now: NOW + 5 });
    expect(save.current.stats.infBestMs).toBe(150000);
    expect(wave4Newly(final.newly)).toEqual(['w4_inf_150']);
    expect(wave4Sparks(final.newly)).toBe(100);
    expect(save.noteInfiniteMs(140000, null, TODAY, NOW + 6)).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.stats.infBestMs).toBe(150000);
  });

  it('quick rounds and duel power-ups: real round ends / started effects count; duel, select and cancel add 0', () => {
    const save = syncedFresh();
    save.noteMatch(true, TODAY, null, NOW, { duel: true });
    save.noteMatch(true, TODAY, null, NOW + 1, { quickRound: false });
    expect(save.current.stats.quickRoundsDone).toBe(0);
    for (let i = 0; i < 4; i++) save.noteMatch(false, TODAY, null, NOW + 2 + i, { quickRound: true });
    expect(save.current.stats.quickRoundsDone).toBe(4);
    const fifth = save.noteMatch(true, TODAY, null, NOW + 10, { quickRound: true });
    expect(save.current.stats.quickRoundsDone).toBe(5);
    expect(wave4Newly(fifth.newly)).toEqual(['w4_quick_5']);
    expect(wave4Sparks(fifth.newly)).toBe(30);
    for (let i = 0; i < 20; i++) {
      const res = save.noteMatch(true, TODAY, null, NOW + 20 + i);
      if (i === 19) {
        expect(wave4Newly(res.newly)).toEqual(['w4_quick_25']);
        expect(wave4Sparks(res.newly)).toBe(60);
      }
    }
    expect(save.current.stats.quickRoundsDone).toBe(25);

    // Duel powerups: only a started effect calls the hook; selecting/cancelling does nothing.
    expect(save.current.stats.duelPowerupsUsed).toBe(0);
    for (let i = 0; i < 9; i++) save.noteDuelPowerupUsed(null, TODAY, NOW + 100 + i);
    expect(save.current.stats.duelPowerupsUsed).toBe(9);
    const tenth = save.noteDuelPowerup(null, TODAY, NOW + 110);
    expect(save.current.stats.duelPowerupsUsed).toBe(10);
    expect(wave4Newly(tenth.newly)).toEqual(['w4_duel_power_10']);
    expect(wave4Sparks(tenth.newly)).toBe(30);
    for (let i = 0; i < 40; i++) {
      const res = save.noteDuelPowerupUsed(null, TODAY, NOW + 200 + i);
      if (i === 39) {
        expect(wave4Newly(res.newly)).toEqual(['w4_duel_power_50']);
        expect(wave4Sparks(res.newly)).toBe(60);
      }
    }
    expect(save.current.stats.duelPowerupsUsed).toBe(50);
  });

  it('DEV cheat codes never add wave-4 progress or pay wave-4 badges', () => {
    const save = syncedFresh();
    for (const code of ['ALLSKINS', 'SPARKS500', 'STARS25']) {
      expect(applyCheatCode(code).ok, code).toBe(true);
    }
    const after = new SaveStore();
    expect(after.current.stats.skinsOwned).toBe(0);
    expect(after.current.stats.cratesTouched).toBe(0);
    expect(after.current.stats.fullCrateCount).toBe(0);
    expect(after.current.stats.levelBestCleared).toBe(0);
    expect(after.current.stats.boss1Cleared).toBe(false);
    for (const id of WAVE4_BADGE_IDS) {
      expect(after.current.achPaid[id], id).toBe(false);
      expect(after.current.badges.some((b) => b.id === id), id).toBe(false);
    }
    expect(after.syncBadges(null, TODAY, NOW).newly).toEqual([]);
    expect(save.current.achPaid).toEqual(defaultSave().achPaid);
  });

  it('progress bars show real stored counter values and cap at the target', () => {
    const save = syncedFresh();
    save.mergeWrite({ stats: { ...save.current.stats, skinsOwned: 30, infBestMs: 70000 } as SaveStats });
    expect(badgeProgress('w4_skins_25', save.current, null)).toMatchObject({ value: 25, target: 25 });
    expect(badgeProgress('w4_skins_75', save.current, null)).toMatchObject({ value: 30, target: 75 });
    expect(badgeProgress('w4_inf_60', save.current, null)).toMatchObject({ value: 60000, target: 60000 });
    expect(badgeProgress('w4_inf_150', save.current, null)).toMatchObject({ value: 70000, target: 150000 });
    expect(badgeProgress('w4_season_top', save.current, null)).toMatchObject({ value: 0, target: 6 });
  });
});
