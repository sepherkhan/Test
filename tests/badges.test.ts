import { beforeEach, describe, expect, it } from 'vitest';
import {
  BADGES,
  BADGE_GROUPS,
  BADGE_GROUP_COLORS,
  BADGE_IDS,
  BADGE_REWARD_TOTAL,
  backfillBadges,
  badgeProgress,
  badgeRuleMet,
  bossLevelIds,
  earnedBadgeIds,
  emptyStats,
  getBadge,
  isBadgeId,
  mergeBadgeLists,
  mergeBadgePaid,
  mergeStats,
  newlyEarnedBadges,
  previousDateKey,
  sanitizeBadgePaid,
  sanitizeBadges,
  sanitizeStats,
  sameBadges,
  sameStats,
  type BadgeId,
} from '../src/game/badges';
import { CampaignStore } from '../src/game/campaignSave';
import { STORAGE_KEYS } from '../src/game/config';
import { defaultSave, mergeSaves, SaveStore, sanitizeSave, sameSave } from '../src/game/save';
import { ALL_SKINS, CRATE_LOOT_CATALOGUES, STARTER_SKIN_ID } from '../src/game/skins';
import { t } from '../src/game/strings';
import { encodeSaveCode, importSaveCode } from '../src/backupCode';

const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const TODAY = '2026-12-16';

function fresh(): SaveStore {
  return new SaveStore();
}

function ids(save: SaveStore): BadgeId[] {
  return save.current.badges.map((b) => b.id);
}

function catalogueIds(crate: keyof typeof CRATE_LOOT_CATALOGUES): string[] {
  return CRATE_LOOT_CATALOGUES[crate].map((entry) => entry.id);
}

function secretIds(count: number): string[] {
  const out: string[] = [];
  for (const entries of Object.values(CRATE_LOOT_CATALOGUES)) {
    for (const entry of entries) {
      if (entry.tier === 'secret' && out.length < count) out.push(entry.id);
    }
  }
  return out;
}

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const month = `${dt.getMonth() + 1}`.padStart(2, '0');
  const day = `${dt.getDate()}`.padStart(2, '0');
  return `${dt.getFullYear()}-${month}-${day}`;
}

function levelsCleared(campaign: CampaignStore, list: number[], stars = 1): void {
  const levels: Record<string, { cleared: boolean; stars: number; best: number }> = {};
  for (const level of list) levels[String(level)] = { cleared: true, stars, best: 500 };
  campaign.mergeWrite({ levels });
}

function writeOldSave(overrides: Record<string, unknown>): void {
  const old = { ...defaultSave() } as Record<string, unknown>;
  delete old.badges;
  delete old.badgePaid;
  delete old.stats;
  delete old.badgeMigration;
  delete old.badgeAchBackfill;
  delete old.badgeWave3Backfill;
  delete old.badgeWave4Backfill;
  delete old.achPaid;
  window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...old, ...overrides }));
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('badge catalogue', () => {
  it('has 115 unique badges in nine groups; waves 2-4 append 69 and wave 5 appends 25 in fixed order', () => {
    expect(BADGES).toHaveLength(116);
    expect(BADGE_GROUPS.map((g) => g.id)).toEqual([
      'progress', 'collection', 'play', 'online',
      'crates', 'campaign', 'daily', 'score', 'fun',
    ]);
    expect(new Set(BADGE_IDS).size).toBe(116);
    const wave2 = BADGES.slice(21, 44);
    expect(wave2).toHaveLength(23);
    expect(wave2.map((b) => b.id)).toEqual([
      'ach_col_25', 'ach_col_50', 'ach_col_75', 'ach_col_100', 'ach_col_120',
      'ach_camp_20', 'ach_camp_40', 'ach_camp_60', 'ach_stars_90', 'ach_stars_180',
      'ach_daily_1', 'ach_daily_7', 'ach_daily_30', 'ach_streak_30',
      'ach_score_1k', 'ach_score_5k', 'ach_score_10k', 'ach_score_25k',
      'ach_clean_10', 'ach_revive_10', 'ach_quick_10', 'ach_inf_300', 'ach_ticket_5',
    ]);
    expect(new Set(wave2.map((b) => b.id)).size).toBe(23);
    const wave3 = BADGES.slice(44, 65);
    expect(wave3).toHaveLength(21);
    expect(wave3.map((b) => b.id)).toEqual([
      'ach_glow800', 'ach_run3min', 'ach_star15', 'ach_combo50', 'ach_revive1', 'ach_crate5',
      'ach_questall', 'ach_streak7', 'ach_duel5', 'ach_lvl65', 'ach_skins30', 'ach_season5',
      'ach_week100', 'ach_lvl70', 'ach_skins60', 'ach_glow10000', 'ach_streak28', 'ach_run10min',
      'ach_star210', 'ach_lvl100', 'ach_allquest30',
    ]);
    expect(new Set(wave3.map((b) => b.id)).size).toBe(21);
    const wave4 = BADGES.slice(65, 90);
    expect(wave4).toHaveLength(25);
    expect(wave4.map((b) => b.id)).toEqual([
      'w4_skins_25', 'w4_skins_75', 'w4_crates_20', 'w4_epic_10', 'w4_crate_full',
      'w4_daily_25', 'w4_daily_100', 'w4_week_top10', 'w4_week_top1', 'w4_season_10',
      'w4_season_top', 'w4_calm_10', 'w4_calm_50', 'w4_boss1', 'w4_boss2',
      'w4_boss3', 'w4_boss4', 'w4_level_65', 'w4_level_70', 'w4_inf_60',
      'w4_inf_150', 'w4_quick_5', 'w4_quick_25', 'w4_duel_power_10', 'w4_duel_power_50',
    ]);
    // Wave-3 spec item 18 ach_skins100 is dropped: wave-2 ach_col_100 has the same rule.
    expect(BADGES.some((b) => (b.id as string) === 'ach_skins100')).toBe(false);
    expect(getBadge('ach_col_100')?.reward).toBe(60);
    for (const def of BADGES.slice(0, 21)) expect(def.reward ?? 0).toBe(0);
    expect(wave2.reduce((sum, def) => sum + (def.reward ?? 0), 0)).toBe(1030);
    expect(wave3.reduce((sum, def) => sum + (def.reward ?? 0), 0)).toBe(1115);
    expect(wave4.reduce((sum, def) => sum + (def.reward ?? 0), 0)).toBe(1450);
    const wave5 = BADGES.slice(90, 115);
    expect(wave5).toHaveLength(25);
    expect(wave5.map((b) => b.id)).toEqual([
      'w5_col1', 'w5_col110', 'w5_colcrate', 'w5_dup1', 'w5_dup50',
      'w5_wk1', 'w5_wk8', 'w5_s1', 'w5_s6', 'w5_c1', 'w5_c10', 'w5_c50',
      'w5_g1', 'w5_lv70',
      'w5_q1', 'w5_q7', 'w5_q30', 'w5_p1', 'w5_p5', 'w5_sh1', 'w5_sh10',
      'w5_lv10', 'w5_inf1', 'w5_inf10', 'w5_s2',
    ]);
    expect(wave5.reduce((sum, def) => sum + (def.reward ?? 0), 0)).toBe(1400);
    expect(BADGE_REWARD_TOTAL).toBe(4995);
    for (const group of BADGE_GROUPS) {
      expect(BADGES.filter((b) => b.group === group.id).length).toBeGreaterThan(0);
      expect(group.label.length).toBeGreaterThan(0);
      expect(group.labelZh).toMatch(/[\u4e00-\u9fff]/);
    }
    expect(BADGE_GROUPS.slice(4).map((g) => [g.label, g.labelZh, g.color])).toEqual([
      ['Crate Collector', '收集里程碑', '#FFD36B'],
      ['Campaign and Stars', '战役与星星', '#35F2FF'],
      ['Daily Habit', '每日习惯', '#38E07B'],
      ['Score', '分数', '#FF3EA5'],
      ['Skill and Fun', '技巧与乐趣', '#8A5CFF'],
    ]);
    expect(BADGE_GROUP_COLORS).toEqual({
      crates: '#FFD36B', campaign: '#35F2FF', daily: '#38E07B', score: '#FF3EA5', fun: '#8A5CFF',
    });
    for (const def of wave2) {
      const group = BADGE_GROUPS.find((g) => g.id === def.group)!;
      expect(def.colors[0]).toBe(group.color);
      expect(isBadgeId(def.id)).toBe(true);
      expect(getBadge(def.id)).toBe(def);
      expect(def.reward).toBeGreaterThan(0);
      // Name max 12 EN letters (spaces excluded, matching "Collector III") / 8 ZH chars;
      // rule max 40 EN chars / 16 ZH chars.
      expect(def.name.replace(/\s/g, '').length).toBeLessThanOrEqual(12);
      expect(def.nameZh.length).toBeLessThanOrEqual(8);
      expect(def.rule.length).toBeLessThanOrEqual(40);
      expect(def.ruleZh.length).toBeLessThanOrEqual(16);
      expect(def.name).toBe(t(`badge.${def.id}.name`));
      expect(def.rule).toBe(t(`badge.${def.id}.rule`));
      expect(def.nameZh).toBe(t(`badge.${def.id}.name`, 'zh'));
      expect(def.ruleZh).toBe(t(`badge.${def.id}.rule`, 'zh'));
      expect(def.name).not.toContain('badge.');
      expect(def.rule).not.toContain('badge.');
    }
    for (const def of wave3) {
      const group = BADGE_GROUPS.find((g) => g.id === def.group)!;
      expect(def.colors[0]).toBe(group.color);
      expect(isBadgeId(def.id)).toBe(true);
      expect(getBadge(def.id)).toBe(def);
      expect(def.reward).toBeGreaterThan(0);
      // Wave-3 spec limits: name EN <= 16 chars, ZH <= 6 chars; rule <= 40 EN / 16 ZH chars.
      expect(def.name.length).toBeLessThanOrEqual(16);
      expect(def.nameZh.length).toBeLessThanOrEqual(6);
      expect(def.rule.length).toBeLessThanOrEqual(40);
      expect(def.ruleZh.length).toBeLessThanOrEqual(16);
      expect(def.name).toBe(t(`badge.${def.id}.name`));
      expect(def.rule).toBe(t(`badge.${def.id}.rule`));
      expect(def.nameZh).toBe(t(`badge.${def.id}.name`, 'zh'));
      expect(def.ruleZh).toBe(t(`badge.${def.id}.rule`, 'zh'));
      expect(def.name).not.toContain('badge.');
      expect(def.rule).not.toContain('badge.');
    }
    for (const def of BADGES) {
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.nameZh).toMatch(/[\u4e00-\u9fff]/);
      expect(def.rule.length).toBeGreaterThan(3);
      expect(def.ruleZh).toMatch(/[\u4e00-\u9fff]/);
      expect(def.colors).toHaveLength(2);
      expect(def.colors[0]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(def.colors[1]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(def.colors[0]).not.toBe(def.colors[1]);
    }
  });

  it('rules are plain text with no spending rule', () => {
    for (const def of BADGES) {
      expect(def.rule.toLowerCase()).not.toContain('spend');
      expect(def.rule.toLowerCase()).not.toContain('buy');
    }
  });

  it('boss levels come from the single live boss map (L15, L30, L45, L60, L75)', () => {
    expect(bossLevelIds()).toEqual([15, 30, 45, 60, 75]);
  });

  it('previousDateKey walks calendar days across month and year edges', () => {
    expect(previousDateKey('2026-12-16')).toBe('2026-12-15');
    expect(previousDateKey('2026-01-01')).toBe('2025-12-31');
    expect(previousDateKey('2026-03-01')).toBe('2026-02-28');
    expect(previousDateKey('bad')).toBe('');
  });
});

describe('badge earn rules', () => {
  it('fresh save checkAchievements earns nothing, pays 0 and does not write', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    const raw = window.localStorage.getItem(STORAGE_KEYS.save);
    const res = save.checkAchievements(null, TODAY, NOW);
    expect(res).toEqual({ newly: [], sparks: 0, changed: false });
    expect(ids(save)).toEqual([]);
    expect(save.current.sparks).toBe(0);
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(raw);
  });

  it('awards First Run on the first finished run and never pays old badges', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    const award = save.noteRun('2026-12-10', null, NOW);
    expect(award.newly).toContain('first_run');
    expect(award.sparks).toBe(0);
    expect(ids(save)).toContain('first_run');
    expect(save.current.stats.runs).toBe(1);
    expect(save.current.sparks).toBe(0);
    expect(save.current.badgePaid.first_run).toBe(true);
  });

  it('level badges follow campaign clears and boss clears need all five live bosses', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    const campaign = new CampaignStore();

    levelsCleared(campaign, [10]);
    save.checkAchievements(campaign.current, TODAY, NOW);
    expect(ids(save)).toContain('level_10');
    expect(ids(save)).not.toContain('level_20');

    levelsCleared(campaign, [15, 30, 40, 45, 50, 60]);
    save.checkAchievements(campaign.current, TODAY, NOW);
    expect(ids(save)).toEqual(expect.arrayContaining(['level_10', 'level_30', 'level_40', 'level_50', 'level_60']));
    expect(ids(save)).not.toContain('boss_clears');
    expect(badgeProgress('boss_clears', save.current, campaign.current)).toEqual({ value: 4, target: 5 });
    expect(badgeRuleMet('boss_clears', save.current, campaign.current)).toBe(false);

    levelsCleared(campaign, [20, 45, 75]);
    const res = save.checkAchievements(campaign.current, TODAY, NOW);
    expect(res.newly).toEqual(expect.arrayContaining(['level_20', 'boss_clears']));
    expect(badgeRuleMet('boss_clears', save.current, campaign.current)).toBe(true);
    expect(badgeProgress('boss_clears', save.current, campaign.current)).toEqual({ value: 5, target: 5 });
    expect(ids(save).filter((id) => id.startsWith('level_'))).toHaveLength(6);
  });

  it('collection badges follow owned skins and the live crate catalogues', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toEqual([]);

    expect(badgeRuleMet('first_skin', save.current, null)).toBe(false);
    save.mergeWrite({ owned: [STARTER_SKIN_ID, 'animal-tabby-cat'] });
    save.checkAchievements(null, TODAY, NOW);
    expect(ids(save)).toEqual(['first_skin']);

    const secrets = secretIds(3);
    save.mergeWrite({ owned: [STARTER_SKIN_ID, 'animal-tabby-cat', secrets[0]] });
    save.checkAchievements(null, TODAY, NOW);
    expect(ids(save)).toContain('first_secret');
    expect(ids(save)).not.toContain('three_secrets');
    expect(badgeProgress('three_secrets', save.current, null)).toEqual({ value: 1, target: 3 });

    save.mergeWrite({ owned: [STARTER_SKIN_ID, 'animal-tabby-cat', ...secrets] });
    save.checkAchievements(null, TODAY, NOW);
    expect(ids(save)).toContain('three_secrets');
    expect(badgeProgress('three_secrets', save.current, null)).toEqual({ value: 3, target: 3 });

    const ship = catalogueIds('spaceship');
    save.mergeWrite({ owned: [STARTER_SKIN_ID, ...ship] });
    save.checkAchievements(null, TODAY, NOW);
    expect(ids(save)).toContain('crate_complete');
    expect(ids(save)).not.toContain('all_crates');
    const allProgress = badgeProgress('all_crates', save.current, null);
    const ownedSet = new Set(save.current.owned);
    expect(allProgress?.value).toBe(ALL_SKINS.filter((s) => ownedSet.has(s.id)).length);
    expect(allProgress?.target).toBe(ALL_SKINS.length);
    expect(allProgress!.value).toBeLessThan(allProgress!.target);

    save.mergeWrite({ owned: ALL_SKINS.map((s) => s.id) });
    save.checkAchievements(null, TODAY, NOW);
    expect(ids(save)).toEqual(expect.arrayContaining([
      'first_skin', 'crate_complete', 'first_secret', 'three_secrets', 'all_crates',
      'ach_col_25', 'ach_col_50', 'ach_col_75', 'ach_col_100', 'ach_col_120',
    ]));
    expect(badgeProgress('all_crates', save.current, null)).toEqual({ value: ALL_SKINS.length, target: ALL_SKINS.length });
  });

  it('counts runs: 10 and 100 runs on any finished run', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    for (let i = 0; i < 9; i++) save.noteRun('2026-12-10', null, NOW);
    expect(save.current.stats.runs).toBe(9);
    expect(ids(save)).not.toContain('runs_10');
    expect(badgeProgress('runs_10', save.current, null)).toEqual({ value: 9, target: 10 });

    const tenth = save.noteRun('2026-12-10', null, NOW);
    expect(tenth.newly).toContain('runs_10');
    expect(ids(save)).not.toContain('runs_100');

    for (let i = 0; i < 90; i++) save.noteRun('2026-12-10', null, NOW);
    expect(ids(save)).toContain('runs_100');
    expect(save.current.stats.runs).toBe(100);
    expect(badgeProgress('runs_100', save.current, null)).toEqual({ value: 100, target: 100 });
    expect(badgeRuleMet('runs_10', save.current, null)).toBe(true);
  });

  it('tracks day streaks: 3, 7 and 30 days; a gap resets the current streak but keeps the best', () => {
    const save = fresh();
    save.noteRun('2026-12-01', null, NOW);
    save.noteRun('2026-12-01', null, NOW);
    expect(save.current.stats.streak).toBe(1);
    expect(save.current.stats.bestStreak).toBe(1);
    expect(save.current.stats.runs).toBe(2);

    save.noteRun('2026-12-02', null, NOW);
    expect(save.current.stats.streak).toBe(2);
    expect(ids(save)).not.toContain('streak_3');

    const third = save.noteRun('2026-12-03', null, NOW);
    expect(third.newly).toContain('streak_3');
    expect(save.current.stats.streak).toBe(3);

    for (let day = 4; day <= 7; day++) save.noteRun(`2026-12-0${day}`, null, NOW);
    expect(save.current.stats.bestStreak).toBe(7);
    expect(ids(save)).toContain('streak_7');
    expect(ids(save)).not.toContain('streak_30');

    save.noteRun('2026-12-09', null, NOW);
    expect(save.current.stats.streak).toBe(1);
    expect(save.current.stats.bestStreak).toBe(7);

    window.localStorage.clear();
    const other = fresh();
    for (let i = 0; i < 30; i++) {
      const date = shiftDate('2026-11-01', i);
      other.noteRun(date, null, NOW);
      if (i === 28) expect(ids(other)).not.toContain('streak_30');
    }
    expect(ids(other)).toEqual(expect.arrayContaining(['streak_3', 'streak_7', 'streak_30']));
    expect(other.current.stats.bestStreak).toBe(30);
    expect(other.current.stats.streak).toBe(30);
  });

  it('1v1 badges: first match, then 10 wins (only wins count) and Duelist pays 40', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    const first = save.noteMatch(false, '2026-12-10', null, NOW);
    expect(first.newly).toEqual(['first_run', 'first_online']);
    expect(first.sparks).toBe(0);
    expect(save.current.stats).toMatchObject({ runs: 1, matches: 1, wins: 0, quickWins: 0 });
    expect(ids(save)).not.toContain('wins_10');

    for (let i = 0; i < 9; i++) save.noteMatch(true, '2026-12-10', null, NOW);
    expect(save.current.stats).toMatchObject({ matches: 10, wins: 9, quickWins: 9 });
    expect(ids(save)).not.toContain('wins_10');
    expect(ids(save)).not.toContain('ach_quick_10');
    expect(badgeProgress('wins_10', save.current, null)).toEqual({ value: 9, target: 10 });

    const tenth = save.noteMatch(true, '2026-12-10', null, NOW);
    expect(tenth.newly).toEqual(expect.arrayContaining(['wins_10', 'ach_quick_10']));
    expect(tenth.sparks).toBe(40);
    expect(save.current.stats).toMatchObject({ runs: 11, matches: 11, wins: 10, quickWins: 10 });
    expect(save.current.sparks).toBe(70); // 40 Duelist + 30 wave-4 w4_quick_5 paid on the fifth match
  });

  it('SPARKS badge uses lifetime earned SPARKS only, and crate refunds do not count', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    expect(save.current.stats.sparksEarned).toBe(0);

    save.earnSparks(9999);
    expect(save.checkAchievements(null, TODAY, NOW).newly).not.toContain('sparks_10k');
    expect(save.current.stats.sparksEarned).toBe(9999);
    expect(ids(save)).not.toContain('sparks_10k');
    expect(badgeProgress('sparks_10k', save.current, null)).toEqual({ value: 9999, target: 10_000 });

    save.earnSparks(1);
    const res = save.checkAchievements(null, TODAY, NOW);
    expect(res.newly).toEqual(['sparks_10k']);
    expect(res.sparks).toBe(0);
    expect(save.current.stats.sparksEarned).toBe(10_000);

    window.localStorage.clear();
    const runner = fresh();
    const result = runner.commitRun(1000, 0, '2026-12-10', { now: NOW });
    expect(result.sparks).toBeGreaterThan(0);
    expect(runner.current.stats.sparksEarned).toBe(result.sparks);
    // Score 1K pays 20 SPARKS on the same commit save; old first_run pays 0.
    expect(result.newly).toContain('ach_score_1k');
    expect(result.badgeSparks).toBe(20);
    expect(runner.current.sparks).toBe(result.sparks + 20);

    window.localStorage.clear();
    const opener = fresh();
    opener.mergeWrite({ sparks: 500, owned: ALL_SKINS.map((s) => s.id) });
    opener.syncBadges(null, TODAY, NOW); // migration pays collector badges from provable owned skins
    const beforeEarned = opener.current.stats.sparksEarned;
    const beforeSparks = opener.current.sparks;
    const opened = opener.openCrateBox('spaceship', 1, 12345);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.refund).toBeGreaterThan(0);
    expect(opener.current.sparks).toBe(beforeSparks - 50 + opened.refund + (opened.badgeSparks ?? 0));
    expect(opener.current.sparks).not.toBe(beforeSparks - 50);
    expect(opener.current.stats.sparksEarned).toBe(beforeEarned);
  });
});

describe('migration / backfill on old saves', () => {
  it('sanitize gives old saves empty badges, paid map, zero stats and migration 0', () => {
    const state = sanitizeSave({ v: 1, best: 50, sparks: 20, owned: [STARTER_SKIN_ID], skin: STARTER_SKIN_ID, theme: 'neon' });
    expect(state.badges).toEqual([]);
    expect(state.badgePaid).toEqual({});
    expect(state.stats).toEqual(emptyStats());
    expect(state.badgeMigration).toBe(0);
    expect(state.badgeAchBackfill ?? 0).toBe(0);
    expect(state.best).toBe(50);
  });

  it('old earned badges get badgePaid=true at migration with no SPARKS and no new badge', () => {
    const old = {
      ...defaultSave(),
      sparks: 777,
      sparksAt: 333,
      badges: [
        { id: 'first_run', at: 100, date: '2026-12-01' },
        { id: 'runs_10', at: 200, date: '2026-12-02' },
      ],
      stats: emptyStats(),
      badgeMigration: 1,
    };
    const state = sanitizeSave(old);
    expect(state.badgePaid).toEqual({ first_run: true, runs_10: true });
    expect(state.sparks).toBe(777);
    expect(state.sparksAt).toBe(333);
    expect(state.badges.map((b) => b.id)).toEqual(['first_run', 'runs_10']);
  });

  it('backfills only what the old save proves, keeps SPARKS, and sets timestamps', () => {
    const ship = catalogueIds('spaceship');
    writeOldSave({
      best: 12345,
      sparks: 50_000,
      sparksAt: 1234,
      owned: ship,
      skin: ship[0],
      sound: false,
      daily: ['2026-12-01', '2026-12-02', '2026-12-03'],
    });
    window.localStorage.setItem(
      STORAGE_KEYS.campaign,
      JSON.stringify({
        version: 1,
        levels: {
          '10': { cleared: true, stars: 2, best: 900 },
          '15': { cleared: true, stars: 1, best: 700 },
          '30': { cleared: true, stars: 1, best: 700 },
          '40': { cleared: true, stars: 1, best: 800 },
          '45': { cleared: true, stars: 2, best: 850 },
          '50': { cleared: true, stars: 1, best: 700 },
          '60': { cleared: true, stars: 3, best: 1500 },
          '75': { cleared: true, stars: 1, best: 700 },
        },
        unlockedCosmetics: [],
        achievements: {},
        daily: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'],
      }),
    );

    const save = new SaveStore();
    expect(save.current.badgeMigration).toBe(0);
    expect(save.current.badges).toEqual([]);
    const campaign = new CampaignStore();
    expect(campaign.current.levels['60'].cleared).toBe(true);

    const res = save.syncBadges(campaign.current, TODAY, NOW);
    expect(res.changed).toBe(true);
    expect(ids(save)).toEqual(expect.arrayContaining([
      'first_run', 'level_10', 'level_40', 'level_50', 'level_60', 'boss_clears',
      'first_skin', 'crate_complete', 'first_secret', 'streak_3', 'streak_7',
    ]));
    expect(new Set(res.newly)).toEqual(new Set(ids(save)));
    for (const record of save.current.badges) {
      expect(record.at).toBe(NOW);
      expect(record.date).toBe(TODAY);
    }
    for (const missing of [
      'level_20', 'three_secrets', 'all_crates', 'streak_30',
      'runs_10', 'runs_100', 'first_online', 'wins_10', 'sparks_10k',
      'ach_score_1k', 'ach_daily_1', 'ach_clean_10', 'ach_revive_10',
      'ach_quick_10', 'ach_inf_300', 'ach_ticket_5',
    ]) {
      expect(ids(save)).not.toContain(missing);
    }
    // No free SPARKS from old badges. bestScore was not seeded from save.best.
    expect(save.current.sparks).toBe(50_000);
    expect(save.current.sparksAt).toBe(1234);
    expect(save.current.stats.runs).toBe(1);
    expect(save.current.stats.bestScore).toBe(0);
    expect(save.current.badgeMigration).toBe(1);
    for (const record of save.current.badges) expect(save.current.badgePaid[record.id]).toBe(true);
    expect(save.current.sound).toBe(false);

    const stored = sanitizeSave(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) as string));
    expect(stored.sparks).toBe(50_000);
    expect(stored.sparksAt).toBe(1234);
    expect(sameBadges(stored.badges, save.current.badges)).toBe(true);
    expect(stored.badgeMigration).toBe(1);
  });

  it('never backfills a 30-day streak: the save keeps only 14 daily dates', () => {
    const daily: string[] = [];
    for (let i = 0; i < 14; i++) daily.push(shiftDate('2026-11-20', i));
    writeOldSave({ best: 10, daily, sparks: 0, sparksAt: 0 });
    const save = new SaveStore();
    const res = save.syncBadges(null, TODAY, NOW);
    expect(save.current.daily).toHaveLength(14);
    expect(save.current.stats.bestStreak).toBe(14);
    expect(res.newly).toEqual(expect.arrayContaining(['first_run', 'streak_3', 'streak_7']));
    expect(ids(save)).not.toContain('streak_30');
    expect(ids(save)).not.toContain('ach_streak_30');
    expect(save.current.stats.runs).toBe(1);
  });

  it('an old save with no proof gets nothing and no SPARKS change', () => {
    writeOldSave({ best: 0, sparks: 0, sparksAt: 0, owned: [STARTER_SKIN_ID] });
    const save = new SaveStore();
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res).toEqual({ newly: [], changed: true });
    expect(ids(save)).toEqual([]);
    expect(save.current.sparks).toBe(0);
    expect(save.current.stats).toEqual(emptyStats());
    expect(save.current.badgeMigration).toBe(1);
    expect(save.current.badgeAchBackfill).toBe(1);
  });

  it('a fresh save stays at 0 on first sync and on reload', () => {
    const save = fresh();
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res).toEqual({ newly: [], changed: true });
    expect(ids(save)).toEqual([]);
    expect(save.current.badgeMigration).toBe(1);
    expect(save.current.badgeAchBackfill).toBe(1);
    expect(save.current.sparks).toBe(0);
    const raw = window.localStorage.getItem(STORAGE_KEYS.save);
    const reloaded = new SaveStore();
    expect(reloaded.syncBadges(null, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
    expect(ids(reloaded)).toEqual([]);
    expect(reloaded.current.sparks).toBe(0);
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(raw);
  });

  it('does not backfill a badge from owned skins alone as a finished run', () => {
    const state = sanitizeSave({ ...defaultSave(), lastPlayDate: '' });
    const ship = catalogueIds('spaceship');
    state.owned = [STARTER_SKIN_ID, ...ship];
    state.stats = emptyStats();
    state.badgeMigration = 0;
    const added = backfillBadges(state, null, TODAY, NOW);
    expect(added).not.toContain('first_run');
    expect(added).toContain('first_skin');
    expect(added).toContain('crate_complete');
    expect(state.stats.runs).toBe(0);
    expect(state.sparks).toBe(0);
  });

  it('is idempotent: a second sync changes nothing and never duplicates badges', () => {
    writeOldSave({
      best: 400,
      sparks: 900,
      sparksAt: 55,
      owned: [STARTER_SKIN_ID, catalogueIds('spaceship')[1]],
      daily: ['2026-12-10', '2026-12-11'],
    });
    const save = new SaveStore();
    save.syncBadges(null, TODAY, NOW);
    const firstBadges = save.current.badges.map((b) => ({ ...b }));
    const firstStats = { ...save.current.stats };
    const firstRaw = window.localStorage.getItem(STORAGE_KEYS.save);

    const again = save.syncBadges(null, TODAY, NOW + 100_000);
    expect(again).toEqual({ newly: [], changed: false });
    expect(save.current.badges).toEqual(firstBadges);
    expect(save.current.stats).toEqual(firstStats);
    expect(save.current.badgeMigration).toBe(1);
    expect(save.current.badgeAchBackfill).toBe(1);
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(firstRaw);

    const reloaded = new SaveStore();
    expect(reloaded.current.badges).toEqual(firstBadges);
    expect(reloaded.syncBadges(null, TODAY, NOW + 200_000)).toEqual({ newly: [], changed: false });
    expect(reloaded.current.badges).toEqual(firstBadges);
    expect(reloaded.current.sparks).toBe(900);
    expect(reloaded.current.sparksAt).toBe(55);

    const state = sanitizeSave({ ...reloaded.current, badgeMigration: 0 });
    const added = backfillBadges(state, null, TODAY, NOW + 300_000);
    expect(added).toEqual([]);
    expect(new Set(state.badges.map((b) => b.id)).size).toBe(state.badges.length);
    expect(state.badges).toEqual(firstBadges);
  });

  it('newly earned badges keep their first unlock time when re-evaluated', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    save.noteRun('2026-12-10', null, NOW);
    const before = save.current.badges;
    const res = save.checkAchievements(null, '2026-12-11', NOW + 86_400_000);
    expect(res.newly).toEqual([]);
    expect(save.current.badges).toEqual(before);
  });
});

describe('save merge, validation and reset', () => {
  it('merges badges by earliest unlock, paid map by union and lifetime stats by max', () => {
    const a = {
      ...defaultSave(),
      badges: [
        { id: 'first_run' as const, at: 200, date: '2026-12-02' },
        { id: 'level_10' as const, at: 400, date: '2026-12-04' },
      ],
      badgePaid: { first_run: true as const, level_10: true as const, ach_score_1k: true as const },
      stats: { ...emptyStats(), runs: 5, streak: 3, bestStreak: 3, lastPlayDate: '2026-12-02', matches: 2, wins: 1, sparksEarned: 500, bestScore: 1500, dailyDaysClaimed: 2, lastDailyClaimDay: '2026-12-02', streakBest: 2, revivesUsed: 1, quickWins: 1 },
      badgeMigration: 1,
      badgeAchBackfill: 1,
    };
    const b = {
      ...defaultSave(),
      badges: [
        { id: 'first_run' as const, at: 100, date: '2026-12-01' },
        { id: 'runs_10' as const, at: 300, date: '2026-12-03' },
      ],
      badgePaid: { first_run: true as const, runs_10: true as const, ach_daily_7: true as const },
      stats: { ...emptyStats(), runs: 8, streak: 1, bestStreak: 7, lastPlayDate: '2026-12-05', matches: 4, wins: 4, sparksEarned: 900, bestScore: 6200, dailyDaysClaimed: 9, lastDailyClaimDay: '2026-12-05', streakBest: 7, flawlessClears: 3, quickWins: 4, infiniteBestTime: 300, ticketRuns: 5 },
      badgeMigration: 1,
      badgeAchBackfill: 0,
    };
    const merged = mergeSaves(a, b);
    expect(merged.badges.map((x) => x.id)).toEqual(['first_run', 'level_10', 'runs_10']);
    expect(merged.badges.find((x) => x.id === 'first_run')).toEqual({ id: 'first_run', at: 100, date: '2026-12-01' });
    for (const id of ['first_run', 'level_10', 'runs_10', 'ach_score_1k', 'ach_daily_7']) {
      expect(merged.badgePaid[id]).toBe(true);
    }
    expect(merged.stats).toMatchObject({
      runs: 8, streak: 1, bestStreak: 7, lastPlayDate: '2026-12-05', matches: 4, wins: 4, sparksEarned: 900,
      bestScore: 6200, dailyDaysClaimed: 9, lastDailyClaimDay: '2026-12-05', streakBest: 7,
      flawlessClears: 3, revivesUsed: 1, quickWins: 4, infiniteBestTime: 300, ticketRuns: 5,
    });
    expect(merged.badgeMigration).toBe(1);
    expect(merged.badgeAchBackfill).toBe(1);
    expect(mergeBadgeLists(a.badges, b.badges)).toEqual(merged.badges);
    expect(mergeBadgePaid(a.badgePaid, b.badgePaid)).toEqual(merged.badgePaid);
    expect(mergeStats(a.stats, b.stats)).toEqual(merged.stats);
    expect(sameStats(merged.stats, a.stats)).toBe(false);
    expect(sameStats(merged.stats, b.stats)).toBe(false);
    expect(sameBadges(merged.badges, a.badges)).toBe(false);
    expect(sameBadges(merged.badges, b.badges)).toBe(false);
  });

  it('sanitize drops unknown and bad badge records and clamps stats', () => {
    expect(
      sanitizeBadges([
        { id: 'not_a_badge', at: 1, date: '2026-12-01' },
        null,
        'first_run',
        { id: 'first_run', at: 0, date: '' },
        { id: 'first_run', at: 500, date: '2026-12-02' },
        { id: 'first_run', at: 400, date: '2026-12-01' },
        { id: 'level_10', date: '2026-12-03' },
      ]),
    ).toEqual([
      { id: 'first_run', at: 400, date: '2026-12-01' },
      { id: 'level_10', at: 0, date: '2026-12-03' },
    ]);
    expect(sanitizeBadgePaid({ first_run: true, bad_id: true, level_10: false, runs_10: 1 })).toEqual({ first_run: true });
    expect(sanitizeStats({ runs: -5, streak: 3, bestStreak: 1, lastPlayDate: 'nope', matches: 2, wins: 99, sparksEarned: '5000' }, 4)).toEqual({
      ...emptyStats(),
      streak: 3,
      bestStreak: 3,
      lastPlayDate: '',
      matches: 2,
      wins: 2,
      quickWins: 2,
      sparksEarned: 5000,
      streakBest: 4,
    });
    expect(sanitizeStats(null, 30).streakBest).toBe(30);
    expect(sanitizeStats({ bestScore: -5, infiniteBestTime: -1, dailyDaysClaimed: 'nope', lastDailyClaimDay: 'bad', ticketRuns: -9 })).toEqual(emptyStats());
  });

  it('mergeWrite from a stale tab never lowers lifetime stats or drops badges', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    save.noteMatch(true, '2026-12-10', null, NOW);
    const earned = ids(save);
    save.mergeWrite({ stats: emptyStats(), badges: [] });
    expect(ids(save)).toEqual(earned);
    expect(save.current.stats.matches).toBe(1);
    expect(save.current.stats.wins).toBe(1);
    expect(save.current.stats.quickWins).toBe(1);
    expect(save.current.stats.runs).toBe(1);
  });

  it('full reset clears SPARKS, badges, badgePaid and stats together', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    save.mergeWrite({ sparks: 500, owned: ALL_SKINS.slice(0, 25).map((s) => s.id) });
    save.checkAchievements(null, TODAY, NOW);
    expect(ids(save)).toContain('ach_col_25');
    expect(save.current.sparks).toBe(520);

    const reset = save.resetProgress(true);
    expect(reset.sparks).toBe(0);
    expect(reset.owned).toEqual([STARTER_SKIN_ID]);
    expect(reset.badges).toEqual([]);
    expect(reset.badgePaid).toEqual({});
    expect(reset.stats).toEqual(emptyStats());
    expect(reset.badgeMigration).toBe(0);
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toEqual([]);
    expect(save.current.sparks).toBe(0);
    expect(save.current.badgeMigration).toBe(1);
  });

  it('KEEP reset keeps SPARKS, owned skins, badges AND badgePaid; re-reaching pays 0', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    save.mergeWrite({ owned: ALL_SKINS.slice(0, 25).map((s) => s.id), sparks: 120 });
    save.checkAchievements(null, TODAY, NOW);
    expect(ids(save)).toContain('ach_col_25');
    const paidBefore = { ...save.current.badgePaid };
    const sparksBefore = save.current.sparks;
    expect(ids(save)).toEqual(expect.arrayContaining(['first_skin', 'ach_col_25']));

    const after = save.resetProgress(false);
    expect(after.sparks).toBe(sparksBefore);
    expect(after.badges.map((b) => b.id)).toContain('ach_col_25');
    expect(after.badgePaid).toEqual(paidBefore);
    expect(after.stats).toEqual(emptyStats());
    expect(after.best).toBe(0);
    // Reaching the same thresholds after KEEP reset never pays the paid ids again.
    const again = save.checkAchievements(null, TODAY, NOW + 10_000);
    expect(again.sparks).toBe(0);
    expect(save.current.sparks).toBe(sparksBefore);
    expect(save.current.stats.runs).toBe(0);
  });
});

describe('backup code with badges', () => {
  it('includes badges, badgePaid and stats and restores them on a fresh device', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    save.mergeWrite({ owned: [STARTER_SKIN_ID, catalogueIds('spaceship')[1]], sparks: 300 });
    const campaign = new CampaignStore();
    levelsCleared(campaign, [10, 11, 12]);
    save.checkAchievements(campaign.current, '2026-12-10', NOW);
    save.noteMatch(true, '2026-12-10', campaign.current, NOW);
    const before = save.current;
    expect(ids(save)).toEqual(expect.arrayContaining(['first_run', 'first_online', 'first_skin']));
    expect(before.stats.matches).toBe(1);
    const sparksBefore = before.sparks;
    const code = encodeSaveCode();

    window.localStorage.clear();
    expect(importSaveCode(code).ok).toBe(true);
    const restored = new SaveStore().current;
    expect(restored.badges).toEqual(before.badges);
    expect(restored.badgePaid).toEqual(before.badgePaid);
    expect(restored.stats).toEqual(before.stats);
    expect(restored.badgeMigration).toBe(1);
    expect(restored.sparks).toBe(sparksBefore);
    const again = importSaveCode(code);
    expect(again.ok).toBe(true);
    expect(new SaveStore().current.sparks).toBe(sparksBefore);
    expect(new SaveStore().syncBadges(new CampaignStore().current, TODAY, NOW + 1000)).toEqual({ newly: [], changed: false });
  });

  it('an imported old backup pays nothing extra for old earned data and stays stable', () => {
    const raw = { ...defaultSave() } as Record<string, unknown>;
    delete raw.badges;
    delete raw.badgePaid;
    delete raw.stats;
    delete raw.badgeMigration;
    delete raw.badgeAchBackfill;
    const old = { ...raw, best: 777, sparks: 4321, sparksAt: 999, daily: ['2026-12-14', '2026-12-15', '2026-12-16'] };
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(old));
    const code = encodeSaveCode();
    window.localStorage.clear();
    expect(importSaveCode(code).ok).toBe(true);
    const imported = new SaveStore();
    expect(imported.current.sparks).toBe(4321);
    expect(imported.current.stats.bestScore).toBe(0);
    const before = imported.current.sparks;
    imported.syncBadges(null, TODAY, NOW);
    expect(imported.current.sparks).toBe(before);
    expect(imported.syncBadges(null, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
  });
});

describe('earnedBadgeIds helper', () => {
  it('lists all passing rules, earned or not, in catalogue order', () => {
    const save = fresh();
    save.mergeWrite({ owned: ALL_SKINS.map((s) => s.id), best: 100 });
    const list = earnedBadgeIds(save.current, null);
    expect(list).toEqual(expect.arrayContaining([
      'first_skin', 'crate_complete', 'first_secret', 'three_secrets', 'all_crates',
      'ach_col_25', 'ach_col_75', 'ach_col_120',
    ]));
    expect(new Set(list).size).toBe(list.length);
    for (const id of list) expect(badgeRuleMet(id, save.current, null)).toBe(true);
    expect(save.current.badges).toEqual([]);
    const copy = { ...save.current, badgePaid: {}, stats: { ...save.current.stats } };
    expect(newlyEarnedBadges(copy, null, TODAY, NOW)).toEqual(list);
  });
});
