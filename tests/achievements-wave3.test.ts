import { beforeEach, describe, expect, it } from 'vitest';
import { applyCheatCode } from '../src/cheats';
import {
  BADGES,
  BADGE_REWARD_TOTAL,
  WAVE3_BADGE_IDS,
  WAVE3_REWARD_TOTAL,
  allQuestDays,
  badgeProgress,
  badgeRuleMet,
  emptyStats,
  getBadge,
  isBadgeId,
  mergeStats,
  sanitizeStats,
  sameStats,
  wave3CampaignStars,
  type BadgeId,
  type SaveStats,
} from '../src/game/badges';
import { CampaignStore, type CampaignState } from '../src/game/campaignSave';
import { STORAGE_KEYS } from '../src/game/config';
import { DAILY_HUB_QUEST_IDS, type DailyHubClaim } from '../src/game/daily';
import { GameEngine } from '../src/game/engine';
import { defaultSave, SaveStore } from '../src/game/save';
import { ALL_SKINS } from '../src/game/skins';
import { t } from '../src/game/strings';

const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const TODAY = '2026-12-16';

/** Wave-3 spec table after the wave-2 overlap check (ach_skins100 dropped). */
const WAVE3_REWARDS: Record<string, number> = {
  ach_glow800: 20,
  ach_run3min: 20,
  ach_star15: 20,
  ach_combo50: 20,
  ach_revive1: 15,
  ach_crate5: 20,
  ach_questall: 30,
  ach_streak7: 40,
  ach_duel5: 30,
  ach_lvl65: 40,
  ach_skins30: 40,
  ach_season5: 50,
  ach_week100: 50,
  ach_lvl70: 60,
  ach_skins60: 60,
  ach_glow10000: 80,
  ach_streak28: 80,
  ach_run10min: 100,
  ach_star210: 120,
  ach_lvl100: 120,
  ach_allquest30: 100,
};

function fresh(): SaveStore {
  return new SaveStore();
}

function syncedFresh(): SaveStore {
  const save = new SaveStore();
  save.syncBadges(null, TODAY, NOW);
  return save;
}

function ids(save: SaveStore): BadgeId[] {
  return save.current.badges.map((b) => b.id);
}

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${`${dt.getMonth() + 1}`.padStart(2, '0')}-${`${dt.getDate()}`.padStart(2, '0')}`;
}

function statsPatch(save: SaveStore, patch: Partial<SaveStats>): void {
  save.mergeWrite({ stats: { ...save.current.stats, ...patch } });
}

function campaignLevels(levelStars: Record<number, number>): CampaignState {
  const levels: CampaignState['levels'] = {};
  for (const [key, stars] of Object.entries(levelStars)) levels[key] = { cleared: true, stars, best: 100 };
  return { version: 1, levels, unlockedCosmetics: [], achievements: {}, daily: [] };
}

function allStarsCampaign(levelCount: number, stars: number): CampaignState {
  const map: Record<number, number> = {};
  for (let i = 1; i <= levelCount; i++) map[i] = stars;
  return campaignLevels(map);
}

function fullDayClaims(date: string, at: number): DailyHubClaim[] {
  return DAILY_HUB_QUEST_IDS.map((id) => ({ id, date, at }));
}

function hubWith(claims: DailyHubClaim[]) {
  return { claims, streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } };
}

/** An old save from just before wave 3: wave-2 migration already done, no wave-3 flag. */
function writeWave2Save(overrides: Record<string, unknown>): void {
  const raw = { ...defaultSave() } as Record<string, unknown>;
  for (const key of ['badges', 'badgePaid', 'achPaid', 'stats', 'badgeMigration', 'badgeAchBackfill', 'badgeWave3Backfill', 'badgeWave4Backfill']) {
    delete raw[key];
  }
  window.localStorage.setItem(
    STORAGE_KEYS.save,
    JSON.stringify({ badgeMigration: 1, badgeAchBackfill: 1, ...raw, ...overrides }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('W3 catalogue, strings and wave-2 overlap check', () => {
  it('ships 21 wave-3 badges (1,115 SPARKS), 90 total after wave 4, and drops the wave-2 duplicate', () => {
    expect(BADGES).toHaveLength(116);
    expect(WAVE3_BADGE_IDS).toEqual(Object.keys(WAVE3_REWARDS));
    expect(WAVE3_BADGE_IDS).toHaveLength(21);
    expect(WAVE3_REWARD_TOTAL).toBe(1115);
    expect(BADGE_REWARD_TOTAL).toBe(4995);
    let sum = 0;
    for (const id of WAVE3_BADGE_IDS) {
      const def = getBadge(id);
      expect(def, id).toBeTruthy();
      expect(def!.reward, `${id} reward`).toBe(WAVE3_REWARDS[id]);
      expect(isBadgeId(id)).toBe(true);
      expect(def!.id.startsWith('ach_')).toBe(true);
      sum += def!.reward ?? 0;
    }
    expect(sum).toBe(1115);
    // Wave 1 (21 badges) and wave 2 (23 badges, 1,030 SPARKS) are unchanged.
    expect(BADGES.slice(0, 21).every((b) => (b.reward ?? 0) === 0)).toBe(true);
    const wave2 = BADGES.filter((b) => b.id.startsWith('ach_') && !WAVE3_BADGE_IDS.includes(b.id));
    expect(wave2).toHaveLength(23);
    expect(wave2.reduce((s, b) => s + (b.reward ?? 0), 0)).toBe(1030);
    expect(getBadge('ach_col_100')?.reward).toBe(60);
    // Overlap check: spec item 18 ach_skins100 = "Own 100 different skins" has the same
    // rule as live wave-2 ach_col_100 = "Own 100 skins", so it is dropped and not paid.
    expect(BADGES.some((b) => (b.id as string) === 'ach_skins100')).toBe(false);
    expect(getBadge('ach_skins100')).toBeUndefined();
    expect(isBadgeId('ach_skins100')).toBe(false);
    expect(t('badge.ach_skins100.name')).toBe('badge.ach_skins100.name');
    expect(t('badge.ach_skins100.rule')).toBe('badge.ach_skins100.rule');
  });

  it('meets the name/rule limits, has EN/ZH strings, and every wave-3 badge has a progress line', () => {
    for (const id of WAVE3_BADGE_IDS) {
      const def = getBadge(id)!;
      expect(def.name.length, `${id} EN name`).toBeLessThanOrEqual(16);
      expect(def.nameZh.length, `${id} ZH name`).toBeLessThanOrEqual(6);
      expect(def.rule.length, `${id} EN rule`).toBeLessThanOrEqual(40);
      expect(def.ruleZh.length, `${id} ZH rule`).toBeLessThanOrEqual(16);
      for (const suffix of ['name', 'rule'] as const) {
        const key = `badge.${id}.${suffix}`;
        const en = t(key);
        const zh = t(key, 'zh');
        expect(en, `${key} EN`).not.toBe(key);
        expect(zh, `${key} ZH`).not.toBe(key);
        expect(en.length).toBeGreaterThan(0);
        expect(zh.length).toBeGreaterThan(0);
        expect(en).not.toBe(zh);
        expect(zh).toMatch(/[\u4e00-\u9fff]/);
      }
      const progress = badgeProgress(id, defaultSave(), null);
      expect(progress, `${id} progress`).not.toBeNull();
      expect(typeof progress!.label, `${id} label`).toBe('string');
      expect(progress!.label!.length).toBeGreaterThan(0);
      expect(progress!.value).toBeGreaterThanOrEqual(0);
      expect(progress!.value).toBeLessThanOrEqual(progress!.target);
      expect(progress!.target).toBeGreaterThan(0);
    }
    expect(t('ach.prog')).toBe('{n}');
    expect(t('ach.prog.best')).toBe('Best {n}');
    expect(t('ach.prog.best', 'zh')).toBe('最佳 {n}');
  });

  it('shows short Best/n progress labels and caps values at the target', () => {
    const base = defaultSave();
    const save = {
      ...base,
      owned: ALL_SKINS.slice(0, 59).map((s) => s.id),
      stats: {
        ...base.stats,
        hazardsDodged: 12345,
        bestCombo: 60,
        cratesOpened: 7,
        duelsFinished: 3,
        revivesUsed: 2,
        streakBest: 9,
        infiniteBestTime: 240,
        ticketInfiniteBestTime: 700,
        ticketBestLevel: 66,
        seasonBestPoints: 350,
        weeklyBestRank: 42,
      },
      dailyHub: {
        ...base.dailyHub,
        claims: [...fullDayClaims('2026-12-01', 1), ...fullDayClaims('2026-12-02', 2)],
      },
    };
    const camp = allStarsCampaign(70, 3);
    expect(badgeProgress('ach_glow800', save, camp)).toEqual({ value: 800, target: 800, label: '800 / 800' });
    expect(badgeProgress('ach_glow10000', save, camp)?.label).toBe('10000 / 10000');
    expect(badgeProgress('ach_run3min', save, camp)).toEqual({ value: 180, target: 180, label: 'Best 180 / 180 s' });
    expect(badgeProgress('ach_run10min', save, camp)?.label).toBe('Best 600 / 600 s');
    expect(badgeProgress('ach_star15', save, camp)).toEqual({ value: 15, target: 15, label: 'Best 15 / 15' });
    expect(badgeProgress('ach_star210', save, camp)).toEqual({ value: 210, target: 210, label: 'Best 210 / 210' });
    expect(badgeProgress('ach_combo50', save, camp)?.label).toBe('Best 50 / 50');
    expect(badgeProgress('ach_revive1', save, camp)).toEqual({ value: 1, target: 1, label: '1 / 1' });
    expect(badgeProgress('ach_crate5', save, camp)?.label).toBe('5 / 5');
    expect(badgeProgress('ach_questall', save, camp)).toEqual({ value: 1, target: 1, label: '1 / 1' });
    expect(badgeProgress('ach_allquest30', save, camp)?.label).toBe('2 / 30 days');
    expect(badgeProgress('ach_streak7', save, camp)?.label).toBe('Best 7 / 7 days');
    expect(badgeProgress('ach_streak28', save, camp)?.label).toBe('Best 9 / 28 days');
    expect(badgeProgress('ach_duel5', save, camp)).toEqual({ value: 3, target: 5, label: '3 / 5' });
    expect(badgeProgress('ach_lvl65', save, camp)?.label).toBe('Best 65 / 65');
    expect(badgeProgress('ach_lvl70', save, camp)?.label).toBe('Best 66 / 70');
    expect(badgeProgress('ach_lvl100', save, camp)?.label).toBe('Best 66 / 100');
    expect(badgeProgress('ach_skins30', save, camp)?.label).toBe('Best 30 / 30');
    expect(badgeProgress('ach_skins60', save, camp)?.label).toBe('Best 59 / 60');
    expect(badgeProgress('ach_season5', save, camp)?.label).toBe('Best 300 / 300');
    expect(badgeProgress('ach_week100', save, camp)).toEqual({ value: 59, target: 100, label: 'Best #42' });
  });

  it('sanitizes, merges and compares the new wave-3 stats (weekly rank keeps the lowest)', () => {
    expect(sanitizeStats(undefined)).toEqual(emptyStats());
    const a: SaveStats = { ...emptyStats(), hazardsDodged: 800, weeklyBestRank: 50, seasonBestPoints: 300 };
    const b: SaveStats = { ...emptyStats(), hazardsDodged: 100, weeklyBestRank: 20, bestCombo: 50 };
    const merged = mergeStats(a, b);
    expect(merged.hazardsDodged).toBe(800);
    expect(merged.weeklyBestRank).toBe(20);
    expect(merged.bestCombo).toBe(50);
    expect(merged.seasonBestPoints).toBe(300);
    expect(sameStats(a, a)).toBe(true);
    expect(sameStats(a, b)).toBe(false);
    const dirty = sanitizeStats({
      hazardsDodged: -5,
      bestCombo: -1,
      cratesOpened: 'x',
      duelsFinished: -2,
      seasonBestPoints: NaN,
      weeklyBestRank: -3,
      ticketBestLevel: -4,
      ticketInfiniteBestTime: -5,
    } as never);
    expect(dirty).toEqual(emptyStats());
  });
});

describe('W3 pay-once live boundary for every badge', () => {
  type Prep = (save: SaveStore, campaign: CampaignStore) => void;

  function boundary(targetId: BadgeId, prepare: Prep, cross: Prep): void {
    window.localStorage.clear();
    const save = new SaveStore();
    save.syncBadges(null, TODAY, NOW);
    const campaign = new CampaignStore();
    prepare(save, campaign);
    save.checkAchievements(campaign.current, TODAY, NOW); // pay lower thresholds first
    const sparksBefore = save.current.sparks;
    cross(save, campaign);
    const reward = WAVE3_REWARDS[targetId];
    const res = save.checkAchievements(campaign.current, TODAY, NOW);
    expect(res.newly, `${targetId} newly`).toContain(targetId);
    expect(res.sparks, `${targetId} reward`).toBe(reward);
    expect(save.current.sparks - sparksBefore).toBe(reward);
    expect(save.current.badgePaid[targetId]).toBe(true);
    const record = save.current.badges.find((b) => b.id === targetId);
    expect(record, `${targetId} earned record`).toBeTruthy();
    expect(record!.date).toBe(TODAY);

    // Reload and replay never pay the same badge again.
    const reloaded = new SaveStore();
    expect(reloaded.current.badgePaid[targetId]).toBe(true);
    expect(reloaded.current.sparks).toBe(save.current.sparks);
    const again = reloaded.checkAchievements(campaign.current, TODAY, NOW + 1);
    expect(again.newly).not.toContain(targetId);
    expect(again.sparks).toBe(0);
    expect(reloaded.current.sparks).toBe(save.current.sparks);
    const same = save.checkAchievements(campaign.current, TODAY, NOW + 2);
    expect(same.newly).not.toContain(targetId);
    expect(same.sparks).toBe(0);
  }

  const statCases: Array<[BadgeId, keyof SaveStats, number, number]> = [
    ['ach_glow800', 'hazardsDodged', 799, 800],
    ['ach_glow10000', 'hazardsDodged', 9999, 10000],
    ['ach_run3min', 'infiniteBestTime', 179, 180],
    ['ach_run10min', 'ticketInfiniteBestTime', 599, 600],
    ['ach_combo50', 'bestCombo', 49, 50],
    ['ach_revive1', 'revivesUsed', 0, 1],
    ['ach_crate5', 'cratesOpened', 4, 5],
    ['ach_streak7', 'streakBest', 6, 7],
    ['ach_streak28', 'streakBest', 27, 28],
    ['ach_duel5', 'duelsFinished', 4, 5],
    ['ach_lvl65', 'ticketBestLevel', 64, 65],
    ['ach_lvl70', 'ticketBestLevel', 69, 70],
    ['ach_lvl100', 'ticketBestLevel', 99, 100],
    ['ach_season5', 'seasonBestPoints', 299, 300],
    ['ach_week100', 'weeklyBestRank', 101, 100],
  ];

  it('covers every counter threshold at the exact boundary and pays once', () => {
    for (const [id, key, below, at] of statCases) {
      boundary(
        id,
        (save) => statsPatch(save, { [key]: below } as Partial<SaveStats>),
        (save) => statsPatch(save, { [key]: at } as Partial<SaveStats>),
      );
    }
  });

  it('covers the unique skins thresholds 30 and 60', () => {
    boundary(
      'ach_skins30',
      (save) => save.mergeWrite({ owned: ALL_SKINS.slice(0, 29).map((s) => s.id) }),
      (save) => save.mergeWrite({ owned: ALL_SKINS.slice(0, 30).map((s) => s.id) }),
    );
    boundary(
      'ach_skins60',
      (save) => save.mergeWrite({ owned: ALL_SKINS.slice(0, 59).map((s) => s.id) }),
      (save) => save.mergeWrite({ owned: ALL_SKINS.slice(0, 60).map((s) => s.id) }),
    );
  });

  it('covers the daily quest thresholds: one full day and 30 full days', () => {
    boundary(
      'ach_questall',
      (save) => save.mergeWrite({ dailyHub: hubWith(fullDayClaims(TODAY, 1).slice(0, 2)) }),
      (save) => save.mergeWrite({ dailyHub: hubWith(fullDayClaims(TODAY, 1)) }),
    );
    const claims29: DailyHubClaim[] = [];
    const claims30: DailyHubClaim[] = [];
    for (let d = 0; d < 29; d++) claims29.push(...fullDayClaims(shiftDate('2026-11-01', d), 10 + d));
    claims30.push(...claims29, ...fullDayClaims('2026-11-30', 99));
    boundary(
      'ach_allquest30',
      (save) => save.mergeWrite({ dailyHub: hubWith(claims29) }),
      (save) => save.mergeWrite({ dailyHub: hubWith(claims30) }),
    );
  });

  it('covers the campaign star thresholds 15 and 210 from best stars only', () => {
    // 15 stars: 4 levels x 3 + 2 = 14, then level 5 reaches 3 stars.
    const save = syncedFresh();
    const before15 = campaignLevels({ 1: 3, 2: 3, 3: 3, 4: 3, 5: 2 });
    expect(wave3CampaignStars(before15)).toBe(14);
    save.checkAchievements(before15, TODAY, NOW);
    expect(ids(save)).not.toContain('ach_star15');
    const sparksBefore = save.current.sparks;
    const at15 = campaignLevels({ 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 });
    const res15 = save.checkAchievements(at15, TODAY, NOW);
    expect(res15.newly).toContain('ach_star15');
    expect(res15.sparks).toBe(20);
    expect(save.current.sparks - sparksBefore).toBe(20);
    expect(save.current.badgePaid.ach_star15).toBe(true);

    // 210 stars: crafted 70-level campaign (levels 61-70 are not in this branch's level table).
    window.localStorage.clear();
    const save2 = syncedFresh();
    const map209: Record<number, number> = {};
    for (let i = 1; i <= 69; i++) map209[i] = 3;
    map209[70] = 2;
    const before210 = campaignLevels(map209);
    expect(wave3CampaignStars(before210)).toBe(209);
    save2.checkAchievements(before210, TODAY, NOW);
    expect(ids(save2)).not.toContain('ach_star210');
    const at210 = allStarsCampaign(70, 3);
    const res210 = save2.checkAchievements(at210, TODAY, NOW);
    expect(res210.newly).toContain('ach_star210');
    expect(res210.sparks).toBe(120);
    expect(save2.current.badgePaid.ach_star210).toBe(true);
    expect(badgeRuleMet('ach_star210', save2.current, at210)).toBe(true);
    expect(badgeProgress('ach_star210', save2.current, at210)).toEqual({
      value: 210,
      target: 210,
      label: 'Best 210 / 210',
    });
    const reloaded = new SaveStore();
    const again = reloaded.checkAchievements(at210, TODAY, NOW + 1);
    expect(again.newly).not.toContain('ach_star210');
    expect(again.sparks).toBe(0);
  });

  it('counts best stars per level only, caps each level at 3 and total at 210', () => {
    // Replays or bad stars never add more than 3 per level; invalid level keys are ignored.
    expect(wave3CampaignStars(campaignLevels({ 1: 5, 2: 1, 3: 3, 0: 3, 101: 3 }))).toBe(7);
    expect(wave3CampaignStars(allStarsCampaign(100, 3))).toBe(210);
    expect(wave3CampaignStars(null)).toBe(0);
  });
});

describe('W3 live event hooks', () => {
  it('commitRun adds dodge deltas, keeps best combo per run and never counts crates or duels', () => {
    const save = syncedFresh();
    const c1 = save.commitRun(300, 0, TODAY, { dodges: 400, maxCombo: 49, now: NOW });
    expect(save.current.stats.hazardsDodged).toBe(400);
    expect(save.current.stats.bestCombo).toBe(49);
    expect(c1.newly).not.toContain('ach_glow800');
    expect(c1.newly).not.toContain('ach_combo50');

    const c2 = save.commitRun(300, 0, TODAY, { dodges: 400, maxCombo: 50, now: NOW + 1 });
    expect(save.current.stats.hazardsDodged).toBe(800);
    expect(save.current.stats.bestCombo).toBe(50);
    expect(c2.newly).toEqual(expect.arrayContaining(['ach_glow800', 'ach_combo50']));
    expect(c2.badgeSparks).toBe(40);
    expect(save.current.stats.cratesOpened).toBe(0);
    expect(save.current.stats.duelsFinished).toBe(0);

    // A later run with a lower combo does not lower bestCombo or pay again.
    const sparksBefore = save.current.sparks;
    const c3 = save.commitRun(300, 0, TODAY, { dodges: 0, maxCombo: 12, now: NOW + 2 });
    expect(save.current.stats.bestCombo).toBe(50);
    expect(c3.newly).not.toContain('ach_combo50');
    expect(c3.badgeSparks).toBe(0);
    expect(save.current.sparks - sparksBefore).toBe(c3.sparks);
  });

  it('a revived run commit adds only the new dodge delta and pays each badge once', () => {
    const save = syncedFresh();
    const first = save.commitRun(1000, 0, TODAY, { dodges: 500, now: NOW });
    expect(save.current.stats.hazardsDodged).toBe(500);
    expect(first.newly).not.toContain('ach_glow800');
    const final = save.commitRevivedRun(first, 1200, 0, TODAY, { dodges: 300, now: NOW + 1 });
    expect(final.newly).toContain('ach_glow800');
    expect(save.current.stats.hazardsDodged).toBe(800);
    expect(save.current.badgePaid.ach_glow800).toBe(true);
    const payload = save.commitRevivedRun(first, 1300, 0, TODAY, { dodges: 0, now: NOW + 2 });
    expect(payload.newly).not.toContain('ach_glow800');
    expect(payload.badgeSparks).toBe(0);
    expect(save.current.stats.hazardsDodged).toBe(800);
  });

  it('Three Minutes uses any run; Ten Minutes needs a verified ticket run at the final time', () => {
    const save = syncedFresh();
    const unticketed = save.commitRun(2000, 0, TODAY, { durationSeconds: 600, now: NOW });
    expect(unticketed.newly).toContain('ach_run3min');
    expect(unticketed.newly).not.toContain('ach_run10min');
    expect(save.current.stats.infiniteBestTime).toBe(600);
    expect(save.current.stats.ticketInfiniteBestTime).toBe(0);

    const ticketed = save.commitRun(2000, 0, TODAY, { durationSeconds: 600, ticketRun: true, now: NOW + 1 });
    expect(ticketed.newly).toContain('ach_run10min');
    expect(ticketed.newly).not.toContain('ach_run3min');
    expect(save.current.stats.ticketInfiniteBestTime).toBe(600);
    expect(ticketed.badgeSparks).toBe(100);

    // Revived ticket run: the final run-end time updates the verified best time.
    window.localStorage.clear();
    const s2 = syncedFresh();
    const first = s2.commitRun(1200, 0, TODAY, { durationSeconds: 300, ticketRun: true, now: NOW });
    expect(s2.current.stats.ticketInfiniteBestTime).toBe(300);
    const final = s2.commitRevivedRun(first, 1500, 0, TODAY, {
      durationSeconds: 601,
      ticketRun: true,
      now: NOW + 5,
    });
    expect(s2.current.stats.ticketInfiniteBestTime).toBe(601);
    expect(final.newly).toContain('ach_run10min');
    expect(final.badgeSparks).toBe(100);
    expect(s2.current.stats.ticketRuns).toBe(1);
  });

  it('level clears need a verified ticket; higher clears never lower the record', () => {
    const save = syncedFresh();
    const campaign = new CampaignStore();
    const noTicket = save.completeCampaignClear(campaign.current, {
      level: 65,
      countRun: false,
      today: TODAY,
      now: NOW,
    });
    expect(save.current.stats.ticketBestLevel).toBe(0);
    expect(noTicket.newly).not.toContain('ach_lvl65');

    const at65 = save.completeCampaignClear(campaign.current, {
      level: 65,
      ticketRun: true,
      countRun: false,
      today: TODAY,
      now: NOW + 1,
    });
    expect(save.current.stats.ticketBestLevel).toBe(65);
    expect(at65.newly).toContain('ach_lvl65');
    expect(at65.newly).not.toContain('ach_lvl70');
    expect(at65.sparks).toBe(40);

    const at70 = save.completeCampaignClear(campaign.current, {
      level: 70,
      ticketVerified: true,
      countRun: false,
      today: TODAY,
      now: NOW + 2,
    });
    expect(save.current.stats.ticketBestLevel).toBe(70);
    expect(at70.newly).toContain('ach_lvl70');
    expect(at70.newly).not.toContain('ach_lvl100');
    expect(at70.sparks).toBe(180); // ach_lvl70 (60) + wave-4 w4_level_70 (120)

    const at100 = save.completeCampaignClear(campaign.current, {
      level: 100,
      ticketVerified: true,
      countRun: false,
      today: TODAY,
      now: NOW + 3,
    });
    expect(save.current.stats.ticketBestLevel).toBe(100);
    expect(at100.newly).toContain('ach_lvl100');
    expect(at100.sparks).toBe(120);

    const lower = save.completeCampaignClear(campaign.current, {
      level: 65,
      ticketRun: true,
      countRun: false,
      today: TODAY,
      now: NOW + 4,
    });
    expect(save.current.stats.ticketBestLevel).toBe(100);
    expect(lower.newly).not.toContain('ach_lvl65');
    expect(lower.sparks).toBe(0);
  });

  it('Fifteen Stars unlocks from a live campaign clear using best stars per level', () => {
    const save = syncedFresh();
    const res = save.completeCampaignClear(campaignLevels({ 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 }), {
      countRun: false,
      today: TODAY,
      now: NOW,
    });
    expect(res.newly).toContain('ach_star15');
    expect(res.newly).not.toContain('ach_star210');
    expect(res.sparks).toBe(20);
  });

  it('owning 100 skins pays the wave-2 badge only and never a wave-3 duplicate', () => {
    const save = syncedFresh();
    save.mergeWrite({ owned: ALL_SKINS.slice(0, 99).map((s) => s.id) });
    save.checkAchievements(null, TODAY, NOW); // pays lower skin thresholds
    save.mergeWrite({ owned: ALL_SKINS.slice(0, 100).map((s) => s.id) });
    const res = save.checkAchievements(null, TODAY, NOW + 1);
    expect(res.newly).toEqual(['ach_col_100']);
    expect(res.sparks).toBe(60);
    expect(res.newly.filter((id) => WAVE3_BADGE_IDS.includes(id))).toEqual([]);
    expect(save.current.badgePaid.ach_skins100).toBeUndefined();
  });

  it('paid crate opens count (1x and 10x); the free Daily Hub box never counts', () => {
    const save = syncedFresh();
    save.mergeWrite({ sparks: 2000 });
    for (let i = 0; i < 4; i++) {
      const res = save.openCrateBox('spaceship', 1, 100 + i);
      if (!res.ok) throw new Error('crate open failed');
      expect(save.current.stats.cratesOpened).toBe(i + 1);
      expect(res.newly ?? []).not.toContain('ach_crate5');
    }
    const fifth = save.openCrateBox('spaceship', 1, 200);
    if (!fifth.ok) throw new Error('fifth open failed');
    expect(fifth.newly).toContain('ach_crate5');
    expect(fifth.badgeSparks).toBe(20);
    expect(save.current.stats.cratesOpened).toBe(5);

    save.dailyClaim('free_box', TODAY, 7, NOW);
    expect(save.current.stats.cratesOpened).toBe(5);

    const ten = save.openCrateBox('spaceship', 10, 300);
    if (!ten.ok) throw new Error('ten open failed');
    expect(save.current.stats.cratesOpened).toBe(15);
    expect(ten.newly ?? []).not.toContain('ach_crate5');
  });

  it('a real revive use unlocks Back Up once; the second revive pays nothing', () => {
    const save = syncedFresh();
    const first = save.noteReviveUsed(null, TODAY, NOW);
    expect(first.newly).toContain('ach_revive1');
    expect(first.sparks).toBe(15);
    expect(save.current.stats.revivesUsed).toBe(1);
    const second = save.noteReviveUsed(null, TODAY, NOW + 1);
    expect(second.newly).not.toContain('ach_revive1');
    expect(second.sparks).toBe(0);
    expect(save.current.stats.revivesUsed).toBe(2);
  });

  it('Five Duels counts only matches flagged as finished duels with both players', () => {
    const save = syncedFresh();
    // Bot races, abandons and deadlines never pass duel:true.
    for (let i = 0; i < 6; i++) save.noteMatch(false, TODAY, null, NOW, { duel: false });
    expect(save.current.stats.duelsFinished).toBe(0);
    expect(ids(save)).not.toContain('ach_duel5');

    for (let i = 0; i < 4; i++) save.noteMatch(true, TODAY, null, NOW, { duel: true });
    expect(save.current.stats.duelsFinished).toBe(4);
    expect(ids(save)).not.toContain('ach_duel5');

    const fifth = save.noteMatch(true, TODAY, null, NOW, { duel: true });
    expect(save.current.stats.duelsFinished).toBe(5);
    expect(fifth.newly).toContain('ach_duel5');
    expect(fifth.sparks).toBe(30);
    const sixth = save.noteMatch(true, TODAY, null, NOW, { duel: true });
    expect(sixth.newly).not.toContain('ach_duel5');
    expect(sixth.sparks).toBe(0);
  });

  it('noteSeasonPoints keeps the best season points and pays Season Five once at 300', () => {
    const save = syncedFresh();
    const low = save.noteSeasonPoints(200, null, TODAY, NOW);
    expect(low.sparks).toBe(0);
    expect(save.current.stats.seasonBestPoints).toBe(200);
    const lower = save.noteSeasonPoints(150, null, TODAY, NOW + 1);
    expect(lower).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.stats.seasonBestPoints).toBe(200);
    const at300 = save.noteSeasonPoints(300, null, TODAY, NOW + 2);
    expect(at300.newly).toEqual(['ach_season5']);
    expect(at300.sparks).toBe(50);
    expect(save.current.badgePaid.ach_season5).toBe(true);
    const higher = save.noteSeasonPoints(1000, null, TODAY, NOW + 3);
    expect(higher.newly).toEqual([]);
    expect(higher.sparks).toBe(0);
    expect(save.current.stats.seasonBestPoints).toBe(1000);
  });

  it('noteWeeklyRank saves the best server rank only and pays top 100 once', () => {
    const save = syncedFresh();
    expect(save.noteWeeklyRank(0, null, TODAY, NOW)).toEqual({ newly: [], sparks: 0, changed: false });
    const out = save.noteWeeklyRank(101, null, TODAY, NOW + 1);
    expect(out.newly).toEqual([]);
    expect(out.sparks).toBe(0);
    expect(save.current.stats.weeklyBestRank).toBe(101);
    expect(save.noteWeeklyRank(150, null, TODAY, NOW + 2)).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.stats.weeklyBestRank).toBe(101);
    const at100 = save.noteWeeklyRank(100, null, TODAY, NOW + 3);
    expect(at100.newly).toEqual(['ach_week100']);
    expect(at100.sparks).toBe(50);
    const better = save.noteWeeklyRank(42, null, TODAY, NOW + 4);
    expect(better.newly).toEqual([]);
    expect(better.sparks).toBe(0);
    expect(save.current.stats.weeklyBestRank).toBe(42);
    expect(save.noteWeeklyRank(80, null, TODAY, NOW + 5)).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.stats.weeklyBestRank).toBe(42);
  });

  it('Full Day needs paid claims for all 3 quests on one day; marks without claims do not count', () => {
    const save = syncedFresh();
    const day = '2026-12-20';
    save.dailyMark('level', day);
    save.dailyClaim('quest_level', day, 1, NOW);
    save.dailyMark('crate', day);
    save.dailyClaim('quest_crate', day, 2, NOW + 1);
    expect(ids(save)).not.toContain('ach_questall');
    expect(allQuestDays(save.current)).toBe(0);
    save.dailyMark('quick', day);
    const third = save.dailyClaim('quest_quick', day, 3, NOW + 2);
    expect(third.newly).toContain('ach_questall');
    expect(third.badgeSparks).toBe(30);
    expect(allQuestDays(save.current)).toBe(1);

    // Marks on another day without claim rows do not add a full quest day.
    const other = '2026-12-21';
    save.dailyMark('level', other);
    save.dailyMark('crate', other);
    save.dailyMark('quick', other);
    expect(allQuestDays(save.current)).toBe(1);
    // A repeated claim never adds a duplicate day.
    save.dailyClaim('quest_quick', day, 4, NOW + 3);
    expect(allQuestDays(save.current)).toBe(1);
  });

  it('Thirty Days unlocks on the 30th different full quest day and pays once', () => {
    const save = syncedFresh();
    let last: ReturnType<SaveStore['dailyClaim']> | null = null;
    for (let d = 0; d < 30; d++) {
      const date = shiftDate('2026-11-01', d);
      save.dailyMark('level', date);
      save.dailyClaim('quest_level', date, 1, NOW + d * 10);
      save.dailyMark('crate', date);
      save.dailyClaim('quest_crate', date, 2, NOW + d * 10 + 1);
      save.dailyMark('quick', date);
      last = save.dailyClaim('quest_quick', date, 3, NOW + d * 10 + 2);
      if (d < 29) expect(ids(save)).not.toContain('ach_allquest30');
    }
    expect(allQuestDays(save.current)).toBe(30);
    expect(last!.newly).toContain('ach_allquest30');
    expect(ids(save)).toContain('ach_questall');
    expect(save.current.badgePaid.ach_allquest30).toBe(true);
    const before = save.current.sparks;
    const again = save.checkAchievements(null, TODAY, NOW + 1000);
    expect(again.sparks).toBe(0);
    expect(save.current.sparks).toBe(before);
  });
});

describe('W3 backfill from stored counters only', () => {
  it('an old save with no matching stored counter pays nothing and sets the one-time flag', () => {
    writeWave2Save({ sparks: 500, sparksAt: 77 });
    const save = new SaveStore();
    expect(save.current.badgeWave3Backfill).toBe(0);
    expect(save.current.sparks).toBe(500);
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res.newly).toEqual([]);
    expect(res.sparks ?? 0).toBe(0);
    expect(save.current.sparks).toBe(500);
    expect(ids(save)).toEqual([]);
    expect(save.current.badgePaid).toEqual({});
    expect(save.current.badgeWave3Backfill).toBe(1);
    const reloaded = new SaveStore();
    expect(reloaded.syncBadges(null, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
    expect(reloaded.current.sparks).toBe(500);
  });

  it('backfills only from stored counters, marks earned, and live play skips paid badges', () => {
    const claims: DailyHubClaim[] = [];
    for (let d = 0; d < 30; d++) claims.push(...fullDayClaims(shiftDate('2026-11-01', d), 10 + d));
    writeWave2Save({
      sparks: 500,
      sparksAt: 77,
      owned: ALL_SKINS.slice(0, 60).map((s) => s.id),
      stats: { ...emptyStats(), streakBest: 28, revivesUsed: 1, infiniteBestTime: 200 },
      dailyHub: hubWith(claims),
    });
    const save = new SaveStore();
    expect(save.current.badgeWave3Backfill).toBe(0);
    expect(save.current.sparks).toBe(500);
    const campaign = allStarsCampaign(70, 3);
    const res = save.syncBadges(campaign, TODAY, NOW);
    expect(res.newly).toEqual([
      'ach_run3min',
      'ach_star15',
      'ach_revive1',
      'ach_questall',
      'ach_streak7',
      'ach_skins30',
      'ach_skins60',
      'ach_streak28',
      'ach_star210',
      'ach_allquest30',
    ]);
    expect(res.sparks).toBe(20 + 20 + 15 + 30 + 40 + 40 + 60 + 80 + 120 + 100);
    expect(res.sparks).toBe(525);
    expect(save.current.sparks).toBe(1025);
    expect(save.current.badgeWave3Backfill).toBe(1);
    for (const id of res.newly) {
      expect(save.current.badgePaid[id]).toBe(true);
      const record = save.current.badges.find((b) => b.id === id);
      expect(record, `${id} earned`).toBeTruthy();
      expect(record!.date).toBe(TODAY);
    }
    // Counters that did not exist in the old save stay 0 and pay nothing.
    expect(save.current.badgePaid.ach_glow800).toBeUndefined();
    expect(save.current.badgePaid.ach_glow10000).toBeUndefined();
    expect(save.current.badgePaid.ach_combo50).toBeUndefined();
    expect(save.current.badgePaid.ach_crate5).toBeUndefined();
    expect(save.current.badgePaid.ach_duel5).toBeUndefined();
    expect(save.current.badgePaid.ach_lvl65).toBeUndefined();
    expect(save.current.badgePaid.ach_lvl70).toBeUndefined();
    expect(save.current.badgePaid.ach_lvl100).toBeUndefined();
    expect(save.current.badgePaid.ach_run10min).toBeUndefined();
    expect(save.current.badgePaid.ach_season5).toBeUndefined();
    expect(save.current.badgePaid.ach_week100).toBeUndefined();
    expect(save.current.stats).toMatchObject({
      hazardsDodged: 0,
      bestCombo: 0,
      cratesOpened: 0,
      duelsFinished: 0,
      seasonBestPoints: 0,
      weeklyBestRank: 0,
      ticketBestLevel: 0,
      ticketInfiniteBestTime: 0,
      streakBest: 28,
      revivesUsed: 1,
      infiniteBestTime: 200,
    });
    expect(badgeProgress('ach_star210', save.current, campaign)).toEqual({
      value: 210,
      target: 210,
      label: 'Best 210 / 210',
    });
    // Reload: no second payout.
    const reloaded = new SaveStore();
    const reloadedCampaign = new SaveStore();
    expect(reloaded.current.sparks).toBe(1025);
    expect(reloaded.syncBadges(campaign, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
    expect(reloaded.current.sparks).toBe(1025);

    // Live play after backfill skips every paid wave-3 badge.
    const live = save.commitRun(3000, 0, TODAY, {
      durationSeconds: 250,
      dodges: 100,
      maxCombo: 20,
      now: NOW + 5,
    });
    expect((live.newly ?? []).filter((id) => WAVE3_BADGE_IDS.includes(id))).toEqual([]);
    expect(save.noteInfiniteTime(200, null, TODAY, NOW + 6)).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.sparks).toBe(1025 + (live.sparks ?? 0) + (live.badgeSparks ?? 0));
    const raw = window.localStorage.getItem(STORAGE_KEYS.save);
    expect(reloadedCampaign.syncBadges(campaign, TODAY, NOW + 7)).toEqual({ newly: [], changed: false });
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(raw);
  });

  it('the paid map blocks a second backfill pay for an already paid wave-3 badge', () => {
    writeWave2Save({
      sparks: 400,
      sparksAt: 11,
      badges: [{ id: 'ach_glow800', at: 50, date: '2026-12-01' }],
      badgePaid: { ach_glow800: true },
      stats: { ...emptyStats(), hazardsDodged: 900 },
    });
    const save = new SaveStore();
    expect(save.current.sparks).toBe(400);
    expect(save.current.badgePaid.ach_glow800).toBe(true);
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res.newly).toEqual([]);
    expect(res.sparks ?? 0).toBe(0);
    expect(save.current.sparks).toBe(400);
    expect(ids(save)).toEqual(['ach_glow800']);
    expect(save.current.badges[0].date).toBe('2026-12-01');
    expect(save.current.badgeWave3Backfill).toBe(1);
    const reloaded = new SaveStore();
    expect(reloaded.syncBadges(null, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
    expect(reloaded.current.sparks).toBe(400);
  });

  it('KEEP reset keeps wave-3 paid badges and the flag; full reset clears them together', () => {
    const save = syncedFresh();
    statsPatch(save, { hazardsDodged: 800 });
    const first = save.checkAchievements(null, TODAY, NOW);
    expect(first.newly).toContain('ach_glow800');
    expect(first.sparks).toBe(20);

    const kept = save.resetProgress(false);
    expect(kept.badgePaid.ach_glow800).toBe(true);
    expect(kept.badgeWave3Backfill).toBe(1);
    expect(kept.badges.map((b) => b.id)).toContain('ach_glow800');
    expect(kept.stats).toEqual(emptyStats());
    statsPatch(save, { hazardsDodged: 800 });
    const again = save.checkAchievements(null, TODAY, NOW + 1);
    expect(again.newly).not.toContain('ach_glow800');
    expect(again.sparks).toBe(0);

    const full = save.resetProgress(true);
    expect(full.badgePaid).toEqual({});
    expect(full.badges).toEqual([]);
    expect(full.badgeWave3Backfill).toBe(0);
    expect(full.stats).toEqual(emptyStats());
  });
});

describe('W3 caps, DEV isolation and one-save total', () => {
  it('DEV cheats never pay or backfill wave-3 badges from cheated data', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    for (const code of ['ALLSKINS', 'SPARKS500', 'STARS25']) {
      expect(applyCheatCode(code).ok, code).toBe(true);
    }
    const after = new SaveStore();
    expect(after.current.sparks).toBeGreaterThan(0);
    const beforeSync = after.current.sparks;
    const res = new SaveStore().syncBadges(null, TODAY, NOW);
    expect(res.newly).toEqual([]);
    expect(res.sparks ?? 0).toBe(0);
    const clean = new SaveStore();
    expect(clean.current.sparks).toBe(beforeSync);
    expect(clean.current.badges.filter((b) => WAVE3_BADGE_IDS.includes(b.id))).toEqual([]);
    for (const id of WAVE3_BADGE_IDS) expect(clean.current.badgePaid[id]).toBeUndefined();
    expect(clean.current.stats.hazardsDodged).toBe(0);
    expect(clean.current.stats.cratesOpened).toBe(0);
    expect(clean.current.stats.duelsFinished).toBe(0);
    expect(clean.current.stats.ticketBestLevel).toBe(0);
  });

  it('one save unlocks every shipped wave-3 badge for exactly 1,115 SPARKS and never more', () => {
    const save = syncedFresh();
    save.mergeWrite({ owned: ALL_SKINS.map((s) => s.id) });
    save.mergeWrite({
      stats: {
        ...save.current.stats,
        hazardsDodged: 10000,
        bestCombo: 50,
        cratesOpened: 5,
        duelsFinished: 5,
        revivesUsed: 1,
        streakBest: 28,
        infiniteBestTime: 180,
        ticketInfiniteBestTime: 600,
        ticketBestLevel: 100,
        seasonBestPoints: 300,
        weeklyBestRank: 1,
      },
    });
    const claims: DailyHubClaim[] = [];
    for (let d = 0; d < 30; d++) claims.push(...fullDayClaims(shiftDate('2026-11-01', d), 1));
    save.mergeWrite({ dailyHub: hubWith(claims) });
    const res = save.checkAchievements(allStarsCampaign(70, 3), TODAY, NOW);
    expect(res.sparks).toBeGreaterThan(0);

    const paidWave3 = WAVE3_BADGE_IDS.filter((id) => save.current.badgePaid[id]);
    expect(paidWave3).toEqual([...WAVE3_BADGE_IDS]);
    const paidSparks = paidWave3.reduce((sum, id) => sum + WAVE3_REWARDS[id], 0);
    expect(paidSparks).toBe(1115);
    expect(paidSparks).toBe(WAVE3_REWARD_TOTAL);
    expect(paidSparks).toBeLessThanOrEqual(WAVE3_REWARD_TOTAL);
    expect(save.current.badges.filter((b) => WAVE3_BADGE_IDS.includes(b.id))).toHaveLength(21);

    // Later events and reloads can never add more wave-3 SPARKS to this save.
    const before = save.current.sparks;
    const again = save.checkAchievements(allStarsCampaign(70, 3), TODAY, NOW + 1);
    expect(again.sparks).toBe(0);
    expect(save.current.sparks).toBe(before);
    const reloaded = new SaveStore();
    const reloadAgain = reloaded.checkAchievements(allStarsCampaign(70, 3), TODAY, NOW + 2);
    expect(reloadAgain.sparks).toBe(0);
    expect(reloaded.current.sparks).toBe(before);
  });
});

describe('W3 engine counters', () => {
  it('counts a dodge only while running and alive; maxCombo never decreases until reset', () => {
    const engine = new GameEngine();
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    const H = engine.world.height;
    const cull = (engine as unknown as { cull(): void }).cull.bind(engine);
    const addPast = () => engine.obstacles.push({ y: H + 80, h: 10 } as never);

    addPast();
    cull();
    expect(engine.hazardsDodged).toBe(1);

    engine.mode = 'dying';
    addPast();
    cull();
    expect(engine.hazardsDodged).toBe(1);

    engine.mode = 'running';
    engine.player.alive = false;
    addPast();
    cull();
    expect(engine.hazardsDodged).toBe(1);

    engine.player.alive = true;
    addPast();
    cull();
    expect(engine.hazardsDodged).toBe(2);

    const bump = (engine as unknown as { bumpCombo(): void }).bumpCombo.bind(engine);
    engine.combo = 48;
    bump();
    bump();
    expect(engine.maxCombo).toBe(50);
    engine.combo = 0;
    bump();
    expect(engine.maxCombo).toBe(50);
    expect(engine.combo).toBe(1);

    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    expect(engine.hazardsDodged).toBe(0);
    expect(engine.maxCombo).toBe(0);
  });
});
