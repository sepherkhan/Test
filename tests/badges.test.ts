import { beforeEach, describe, expect, it } from 'vitest';
import {
  BADGES,
  BADGE_GROUPS,
  BADGE_IDS,
  backfillBadges,
  badgeProgress,
  badgeRuleMet,
  bossLevelIds,
  earnedBadgeIds,
  emptyStats,
  getBadge,
  isBadgeId,
  mergeBadgeLists,
  mergeStats,
  newlyEarnedBadges,
  previousDateKey,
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

beforeEach(() => {
  window.localStorage.clear();
});

describe('badge catalogue', () => {
  it('has 46 unique badges in four groups with English and simplified Chinese strings', () => {
    expect(BADGES).toHaveLength(46);
    expect(BADGE_GROUPS.map((g) => g.id)).toEqual(['progress', 'collection', 'play', 'online']);
    expect(new Set(BADGE_IDS).size).toBe(46);
    for (const group of BADGE_GROUPS) {
      expect(BADGES.filter((b) => b.group === group.id).length).toBeGreaterThan(0);
      expect(group.label.length).toBeGreaterThan(0);
      expect(group.labelZh).toMatch(/[\u4e00-\u9fff]/);
    }
    for (const def of BADGES) {
      expect(isBadgeId(def.id)).toBe(true);
      expect(getBadge(def.id)).toBe(def);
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

  it('every badge rule is plain text; old badges pay no SPARKS and wave 5a pays only on claim', () => {
    for (const def of BADGES) {
      expect(def.rule.toLowerCase()).not.toContain('spend');
      expect(def.rule.toLowerCase()).not.toContain('buy');
    }
    for (const def of BADGES.slice(0, 21)) expect(def.reward ?? 0).toBe(0);
    const wave5 = BADGES.slice(21);
    expect(wave5).toHaveLength(25);
    expect(wave5.reduce((sum, def) => sum + (def.reward ?? 0), 0)).toBe(1400);
    for (const def of wave5) expect(def.claimTap).toBe(true);
  });

  it('boss levels come from the level table (currently 40, 50, 60)', () => {
    expect(bossLevelIds()).toEqual([40, 50, 60]);
  });

  it('previousDateKey walks calendar days across month and year edges', () => {
    expect(previousDateKey('2026-12-16')).toBe('2026-12-15');
    expect(previousDateKey('2026-01-01')).toBe('2025-12-31');
    expect(previousDateKey('2026-03-01')).toBe('2026-02-28');
    expect(previousDateKey('bad')).toBe('');
  });
});

describe('badge earn rules', () => {
  it('awards First Run on the first finished run', () => {
    const save = fresh();
    expect(ids(save)).toEqual([]);
    save.noteRun('2026-12-10');
    const res = save.syncBadges(null, '2026-12-10', NOW);
    expect(res.newly).toContain('first_run');
    expect(ids(save)).toContain('first_run');
    expect(save.current.stats.runs).toBe(1);
    expect(save.current.sparks).toBe(0);
  });

  it('level badges follow campaign clears and boss clears need all three bosses', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    const campaign = new CampaignStore();

    levelsCleared(campaign, [10]);
    save.syncBadges(campaign.current, TODAY, NOW);
    expect(ids(save)).toContain('level_10');
    expect(ids(save)).not.toContain('level_20');

    levelsCleared(campaign, [40, 50]);
    save.syncBadges(campaign.current, TODAY, NOW);
    expect(ids(save)).toEqual(expect.arrayContaining(['level_10', 'level_40', 'level_50']));
    expect(ids(save)).not.toContain('boss_clears');
    expect(badgeProgress('boss_clears', save.current, campaign.current)).toEqual({ value: 2, target: 3 });
    expect(badgeRuleMet('boss_clears', save.current, campaign.current)).toBe(false);

    levelsCleared(campaign, [20, 30, 60]);
    const res = save.syncBadges(campaign.current, TODAY, NOW);
    expect(res.newly).toEqual(expect.arrayContaining(['level_20', 'level_30', 'level_60', 'boss_clears']));
    expect(badgeRuleMet('boss_clears', save.current, campaign.current)).toBe(true);
    expect(badgeProgress('boss_clears', save.current, campaign.current)).toEqual({ value: 3, target: 3 });
    // 60 cleared, not more bosses
    expect(ids(save).filter((id) => id.startsWith('level_'))).toHaveLength(6);
  });

  it('collection badges follow owned skins and the live crate catalogues', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toEqual([]);

    // Starter skin only is not a "first skin".
    expect(badgeRuleMet('first_skin', save.current, null)).toBe(false);
    save.mergeWrite({ owned: [STARTER_SKIN_ID, 'animal-tabby-cat'] });
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toEqual(['first_skin']);

    // Secret badges: 1 secret, then 3 secrets.
    const secrets = secretIds(3);
    save.mergeWrite({ owned: [STARTER_SKIN_ID, 'animal-tabby-cat', secrets[0]] });
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toContain('first_secret');
    expect(ids(save)).not.toContain('three_secrets');
    expect(badgeProgress('three_secrets', save.current, null)).toEqual({ value: 1, target: 3 });

    save.mergeWrite({ owned: [STARTER_SKIN_ID, 'animal-tabby-cat', ...secrets] });
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toContain('three_secrets');
    expect(badgeProgress('three_secrets', save.current, null)).toEqual({ value: 3, target: 3 });

    // Complete one crate, but not all crates yet.
    const ship = catalogueIds('spaceship');
    save.mergeWrite({ owned: [STARTER_SKIN_ID, ...ship] });
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toContain('crate_complete');
    expect(ids(save)).not.toContain('all_crates');
    const shipSecret = CRATE_LOOT_CATALOGUES.spaceship.find((e) => e.tier === 'secret');
    expect(shipSecret).toBeTruthy();
    expect(badgeProgress('crate_complete', save.current, null)).toEqual({ value: ship.length, target: ship.length });
    const allProgress = badgeProgress('all_crates', save.current, null);
    const ownedSet = new Set(save.current.owned);
    expect(allProgress?.value).toBe(ALL_SKINS.filter((s) => ownedSet.has(s.id)).length);
    expect(allProgress?.target).toBe(ALL_SKINS.length);
    expect(allProgress!.value).toBeLessThan(allProgress!.target);

    // Own every skin in every crate.
    save.mergeWrite({ owned: ALL_SKINS.map((s) => s.id) });
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toEqual(expect.arrayContaining(['first_skin', 'crate_complete', 'first_secret', 'three_secrets', 'all_crates']));
    expect(badgeProgress('all_crates', save.current, null)).toEqual({ value: ALL_SKINS.length, target: ALL_SKINS.length });
  });

  it('counts runs: 10 and 100 runs on any finished run', () => {
    const save = fresh();
    for (let i = 0; i < 9; i++) save.noteRun('2026-12-10');
    save.syncBadges(null, TODAY, NOW);
    expect(save.current.stats.runs).toBe(9);
    expect(ids(save)).not.toContain('runs_10');
    expect(badgeProgress('runs_10', save.current, null)).toEqual({ value: 9, target: 10 });

    save.noteRun('2026-12-10');
    let res = save.syncBadges(null, TODAY, NOW);
    expect(res.newly).toContain('runs_10');
    expect(ids(save)).not.toContain('runs_100');

    for (let i = 0; i < 90; i++) save.noteRun('2026-12-10');
    res = save.syncBadges(null, TODAY, NOW);
    expect(res.newly).toContain('runs_100');
    expect(save.current.stats.runs).toBe(100);
    expect(badgeProgress('runs_100', save.current, null)).toEqual({ value: 100, target: 100 });
    expect(badgeRuleMet('runs_10', save.current, null)).toBe(true);
  });

  it('tracks day streaks: 3, 7 and 30 days; a gap resets the current streak but keeps the best', () => {
    const save = fresh();
    save.noteRun('2026-12-01');
    save.noteRun('2026-12-01');
    save.syncBadges(null, '2026-12-01', NOW);
    expect(save.current.stats.streak).toBe(1);
    expect(save.current.stats.bestStreak).toBe(1);
    expect(save.current.stats.runs).toBe(2);

    save.noteRun('2026-12-02');
    save.syncBadges(null, '2026-12-02', NOW);
    expect(save.current.stats.streak).toBe(2);
    expect(ids(save)).not.toContain('streak_3');

    save.noteRun('2026-12-03');
    let res = save.syncBadges(null, '2026-12-03', NOW);
    expect(res.newly).toEqual(['streak_3']);
    expect(save.current.stats.streak).toBe(3);

    for (let day = 4; day <= 7; day++) {
      const date = `2026-12-0${day}`;
      save.noteRun(date);
      res = save.syncBadges(null, date, NOW);
    }
    expect(res.newly).toEqual(['streak_7']);
    expect(save.current.stats.bestStreak).toBe(7);
    expect(ids(save)).not.toContain('streak_30');

    // Gap day: current streak resets, best stays.
    save.noteRun('2026-12-09');
    save.syncBadges(null, '2026-12-09', NOW);
    expect(save.current.stats.streak).toBe(1);
    expect(save.current.stats.bestStreak).toBe(7);

    // 30 days in a row on a fresh save.
    window.localStorage.clear();
    const other = fresh();
    for (let i = 0; i < 30; i++) {
      const date = shiftDate('2026-11-01', i);
      other.noteRun(date);
      other.syncBadges(null, date, NOW);
      if (i === 28) expect(ids(other)).not.toContain('streak_30');
    }
    expect(ids(other)).toEqual(expect.arrayContaining(['streak_3', 'streak_7', 'streak_30']));
    expect(other.current.stats.bestStreak).toBe(30);
    expect(other.current.stats.streak).toBe(30);
  });

  it('1v1 badges: first match, then 10 wins (only wins count)', () => {
    const save = fresh();
    save.noteMatch(false, '2026-12-10');
    let res = save.syncBadges(null, '2026-12-10', NOW);
    expect(res.newly).toEqual(['first_run', 'first_online']);
    expect(save.current.stats).toMatchObject({ runs: 1, matches: 1, wins: 0 });
    expect(ids(save)).not.toContain('wins_10');

    for (let i = 0; i < 9; i++) save.noteMatch(true, '2026-12-10');
    save.syncBadges(null, '2026-12-10', NOW);
    expect(save.current.stats).toMatchObject({ matches: 10, wins: 9 });
    expect(ids(save)).not.toContain('wins_10');
    expect(badgeProgress('wins_10', save.current, null)).toEqual({ value: 9, target: 10 });

    save.noteMatch(true, '2026-12-10');
    res = save.syncBadges(null, '2026-12-10', NOW);
    expect(res.newly).toEqual(['wins_10']);
    expect(save.current.stats).toMatchObject({ runs: 11, matches: 11, wins: 10 });
    expect(save.current.sparks).toBe(0);
  });

  it('SPARKS badge uses lifetime earned SPARKS only, and crate refunds do not count', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    expect(save.current.stats.sparksEarned).toBe(0);

    save.earnSparks(9999);
    save.syncBadges(null, TODAY, NOW);
    expect(save.current.stats.sparksEarned).toBe(9999);
    expect(ids(save)).not.toContain('sparks_10k');
    expect(badgeProgress('sparks_10k', save.current, null)).toEqual({ value: 9999, target: 10_000 });

    save.earnSparks(1);
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res.newly).toEqual(['sparks_10k']);
    expect(save.current.stats.sparksEarned).toBe(10_000);

    // A run commit adds its earned SPARKS to the lifetime total.
    window.localStorage.clear();
    const runner = fresh();
    const result = runner.commitRun(1000, 0, '2026-12-10');
    expect(result.sparks).toBeGreaterThan(0);
    expect(runner.current.stats.sparksEarned).toBe(result.sparks);

    // Duplicate refunds from opening a crate change the balance, not lifetime earned SPARKS.
    window.localStorage.clear();
    const opener = fresh();
    opener.mergeWrite({ sparks: 500, owned: ALL_SKINS.map((s) => s.id) });
    const before = opener.current.stats.sparksEarned;
    const opened = opener.openCrateBox('spaceship', 1, 12345);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.refund).toBeGreaterThan(0);
    expect(opener.current.sparks).toBe(500 - 50 + opened.refund);
    expect(opener.current.sparks).not.toBe(450);
    expect(opener.current.stats.sparksEarned).toBe(before);
  });
});

describe('migration / backfill on old saves', () => {
  function writeOldSave(overrides: Record<string, unknown>): void {
    const old = { ...defaultSave() } as Record<string, unknown>;
    delete old.badges;
    delete old.stats;
    delete old.badgeMigration;
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...old, ...overrides }));
  }

  it('sanitize gives old saves an empty badge list, zero stats and migration 0', () => {
    const state = sanitizeSave({ v: 1, best: 50, sparks: 20, owned: [STARTER_SKIN_ID], skin: STARTER_SKIN_ID, theme: 'neon' });
    expect(state.badges).toEqual([]);
    expect(state.stats).toEqual(emptyStats());
    expect(state.badgeMigration).toBe(0);
    expect(state.best).toBe(50);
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
          '40': { cleared: true, stars: 1, best: 800 },
          '50': { cleared: true, stars: 1, best: 700 },
          '60': { cleared: true, stars: 3, best: 1500 },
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
    expect(ids(save)).toEqual([
      'first_run',
      'level_10',
      'level_40',
      'level_50',
      'level_60',
      'boss_clears',
      'first_skin',
      'crate_complete',
      'first_secret',
      'streak_3',
      'streak_7',
    ]);
    expect(new Set(res.newly)).toEqual(new Set(ids(save)));

    // Backfilled badges carry the migration time and date.
    for (const record of save.current.badges) {
      expect(record.at).toBe(NOW);
      expect(record.date).toBe(TODAY);
    }

    // Not proven by the old save: no free badges for runs, 1v1, lifetime sparks or 30-day streak.
    for (const missing of ['level_20', 'level_30', 'three_secrets', 'all_crates', 'streak_30', 'runs_10', 'runs_100', 'first_online', 'wins_10', 'sparks_10k']) {
      expect(ids(save)).not.toContain(missing);
    }

    // No free SPARKS: balance and its timestamp are untouched.
    expect(save.current.sparks).toBe(50_000);
    expect(save.current.sparksAt).toBe(1234);
    expect(save.current.stats).toEqual({
      runs: 1,
      streak: 3,
      bestStreak: 7,
      lastPlayDate: '2026-12-03',
      matches: 0,
      wins: 0,
      sparksEarned: 0,
      calmRuns: 0,
      weeklyPosts: 0,
      seasonClaims: 0,
      guideDone: 0,
      levelSelectReach: 0,
    });
    expect(save.current.sound).toBe(false);
    expect(save.current.badgeMigration).toBe(1);

    // Stored save keeps the same balance and badge list.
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
  });

  it('a fresh save earns nothing on its first sync and keeps migration 1', () => {
    const save = fresh();
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res).toEqual({ newly: [], changed: true });
    expect(ids(save)).toEqual([]);
    expect(save.current.badgeMigration).toBe(1);
    expect(save.current.sparks).toBe(0);
  });

  it('does not backfill a badge from owned skins alone as a finished run', () => {
    const state = sanitizeSave({
      ...defaultSave(),
      lastPlayDate: '',
    });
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
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(firstRaw);

    // A new store loads the same state and still does not add or change anything.
    const reloaded = new SaveStore();
    expect(reloaded.current.badges).toEqual(firstBadges);
    expect(reloaded.syncBadges(null, TODAY, NOW + 200_000)).toEqual({ newly: [], changed: false });
    expect(reloaded.current.badges).toEqual(firstBadges);
    expect(reloaded.current.sparks).toBe(900);
    expect(reloaded.current.sparksAt).toBe(55);

    // Even if the migration flag is cleared by hand, existing records are kept and not duplicated.
    const state = sanitizeSave({ ...reloaded.current, badgeMigration: 0 });
    const added = backfillBadges(state, null, TODAY, NOW + 300_000);
    expect(added).toEqual([]);
    expect(new Set(state.badges.map((b) => b.id)).size).toBe(state.badges.length);
    expect(state.badges).toEqual(firstBadges);
  });

  it('newly earned badges keep their first unlock time when re-evaluated', () => {
    const save = fresh();
    save.noteRun('2026-12-10');
    save.syncBadges(null, '2026-12-10', NOW);
    const before = save.current.badges;
    const res = save.syncBadges(null, '2026-12-11', NOW + 86_400_000);
    expect(res).toEqual({ newly: [], changed: false });
    expect(save.current.badges).toEqual(before);
  });
});

describe('save merge, validation and reset', () => {
  it('merges badges by earliest unlock and lifetime stats by max', () => {
    const a = {
      ...defaultSave(),
      badges: [
        { id: 'first_run' as const, at: 200, date: '2026-12-02' },
        { id: 'level_10' as const, at: 400, date: '2026-12-04' },
      ],
      stats: { ...emptyStats(), runs: 5, streak: 3, bestStreak: 3, lastPlayDate: '2026-12-02', matches: 2, wins: 1, sparksEarned: 500 },
      badgeMigration: 1,
    };
    const b = {
      ...defaultSave(),
      badges: [
        { id: 'first_run' as const, at: 100, date: '2026-12-01' },
        { id: 'runs_10' as const, at: 300, date: '2026-12-03' },
      ],
      stats: { ...emptyStats(), runs: 8, streak: 1, bestStreak: 7, lastPlayDate: '2026-12-05', matches: 4, wins: 4, sparksEarned: 900 },
      badgeMigration: 1,
    };
    const merged = mergeSaves(a, b);
    expect(merged.badges.map((x) => x.id)).toEqual(['first_run', 'level_10', 'runs_10']);
    expect(merged.badges.find((x) => x.id === 'first_run')).toEqual({ id: 'first_run', at: 100, date: '2026-12-01' });
    expect(merged.stats).toEqual({
      runs: 8,
      streak: 1,
      bestStreak: 7,
      lastPlayDate: '2026-12-05',
      matches: 4,
      wins: 4,
      sparksEarned: 900,
      calmRuns: 0,
      weeklyPosts: 0,
      seasonClaims: 0,
      guideDone: 0,
      levelSelectReach: 0,
    });
    expect(merged.badgeMigration).toBe(1);
    expect(mergeBadgeLists(a.badges, b.badges)).toEqual(merged.badges);
    expect(mergeStats(a.stats, b.stats)).toEqual(merged.stats);
    expect(sameStats(merged.stats, a.stats)).toBe(false);
    expect(sameStats(merged.stats, b.stats)).toBe(true);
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
    expect(sanitizeStats({ runs: -5, streak: 3, bestStreak: 1, lastPlayDate: 'nope', matches: 2, wins: 99, sparksEarned: '5000' })).toEqual({
      runs: 0,
      streak: 3,
      bestStreak: 3,
      lastPlayDate: '',
      matches: 2,
      wins: 2,
      sparksEarned: 5000,
      calmRuns: 0,
      weeklyPosts: 0,
      seasonClaims: 0,
      guideDone: 0,
      levelSelectReach: 0,
    });
    expect(sanitizeStats(null)).toEqual(emptyStats());
  });

  it('mergeWrite from a stale tab never lowers lifetime stats or drops badges', () => {
    const save = fresh();
    save.noteMatch(true, '2026-12-10');
    save.syncBadges(null, '2026-12-10', NOW);
    const earned = ids(save);
    save.mergeWrite({ stats: emptyStats(), badges: [] });
    expect(ids(save)).toEqual(earned);
    expect(save.current.stats.matches).toBe(1);
    expect(save.current.stats.wins).toBe(1);
    expect(save.current.stats.runs).toBe(1);
  });

  it('resetProgress clears badges and stats; the kept-skin path only re-proves owned skins', () => {
    const save = fresh();
    const ship = catalogueIds('spaceship');
    save.mergeWrite({ owned: [STARTER_SKIN_ID, ...ship] });
    save.noteRun('2026-12-10');
    save.syncBadges(null, '2026-12-10', NOW);
    expect(ids(save)).toEqual(expect.arrayContaining(['first_run', 'first_skin', 'crate_complete']));

    const reset = save.resetProgress(true);
    expect(reset.sparks).toBe(0);
    expect(reset.owned).toEqual([STARTER_SKIN_ID]);
    expect(reset.badges).toEqual([]);
    expect(reset.stats).toEqual(emptyStats());
    expect(reset.badgeMigration).toBe(0);
    // Fresh state proves nothing, so the next sync awards nothing.
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toEqual([]);
    expect(save.current.badgeMigration).toBe(1);
  });

  it('KEEP reset keeps sparks and owned skins, clears run badges, then re-proves collection badges only', () => {
    const save = fresh();
    const ship = catalogueIds('spaceship');
    save.mergeWrite({ owned: [STARTER_SKIN_ID, ...ship] });
    save.noteRun('2026-12-10');
    save.syncBadges(null, '2026-12-10', NOW);
    const sparksBefore = save.current.sparks;
    save.earnSparks(120);
    const after = save.resetProgress(false);
    expect(after.sparks).toBe(120);
    expect(after.sparksAt).toBeGreaterThan(0);
    expect(after.badges).toEqual([]);
    expect(after.stats).toEqual(emptyStats());
    save.syncBadges(null, TODAY, NOW);
    expect(ids(save)).toEqual(expect.arrayContaining(['first_skin', 'crate_complete']));
    expect(ids(save)).not.toContain('first_run');
    expect(save.current.sparks).toBe(sparksBefore + 120);
    expect(save.current.stats.sparksEarned).toBe(0);
  });
});

describe('backup code with badges', () => {
  it('includes badges and stats in the exported code and restores them on a fresh device', () => {
    const save = fresh();
    save.mergeWrite({ owned: [STARTER_SKIN_ID, catalogueIds('spaceship')[1]], sparks: 300 });
    const campaign = new CampaignStore();
    levelsCleared(campaign, [10, 11, 12]);
    save.noteMatch(true, '2026-12-10');
    save.syncBadges(campaign.current, '2026-12-10', NOW);
    const before = save.current;
    expect(ids(save)).toEqual(expect.arrayContaining(['first_run', 'first_online', 'first_skin']));
    expect(before.stats.matches).toBe(1);

    const code = encodeSaveCode();
    window.localStorage.clear();
    const result = importSaveCode(code);
    expect(result.ok).toBe(true);

    const restored = new SaveStore().current;
    expect(restored.badges).toEqual(before.badges);
    expect(restored.stats).toEqual(before.stats);
    expect(restored.badgeMigration).toBe(1);
    expect(restored.sparks).toBe(before.sparks);
    expect(sameSave(sanitizeSave(restored), sanitizeSave(before))).toBe(true);
    // Syncing after a restore adds nothing and pays no SPARKS.
    const again = new SaveStore();
    expect(again.syncBadges(new CampaignStore().current, TODAY, NOW + 1000)).toEqual({ newly: [], changed: false });
    expect(again.current.sparks).toBe(before.sparks);
  });

  it('an imported old backup without badges is backfilled once after import, with no free SPARKS', () => {
    // Craft an old-shape save (no badges/stats/badgeMigration) and import it via the normal path.
    const raw = { ...defaultSave() } as Record<string, unknown>;
    delete raw.badges;
    delete raw.stats;
    delete raw.badgeMigration;
    const old = { ...raw, best: 777, sparks: 4321, sparksAt: 999, daily: ['2026-12-14', '2026-12-15', '2026-12-16'] };
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(old));
    const code = encodeSaveCode();
    window.localStorage.clear();
    expect(importSaveCode(code).ok).toBe(true);
    const imported = new SaveStore();
    expect(imported.current.badgeMigration).toBe(0);
    const res = imported.syncBadges(null, TODAY, NOW);
    expect(res.newly).toEqual(['first_run', 'streak_3']);
    expect(imported.current.sparks).toBe(4321);
    expect(imported.current.sparksAt).toBe(999);
    expect(imported.syncBadges(null, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
  });
});

describe('earnedBadgeIds helper', () => {
  it('lists all passing rules, earned or not, in catalogue order', () => {
    const save = fresh();
    save.mergeWrite({ owned: ALL_SKINS.map((s) => s.id), best: 100 });
    const list = earnedBadgeIds(save.current, null);
    expect(list).toEqual(expect.arrayContaining(['first_skin', 'crate_complete', 'first_secret', 'three_secrets', 'all_crates']));
    expect(new Set(list).size).toBe(list.length);
    for (const id of list) expect(badgeRuleMet(id, save.current, null)).toBe(true);
    // helper is pure: no badges were saved
    expect(save.current.badges).toEqual([]);
    const copy = { ...save.current, stats: { ...save.current.stats } };
    expect(newlyEarnedBadges(copy, null, TODAY, NOW)).toEqual(list);
  });
});
