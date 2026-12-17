import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeSaveCode, importSaveCode } from '../src/backupCode';
import { applyCheatCode } from '../src/cheats';
import {
  BADGES,
  BADGE_GROUPS,
  BADGE_REWARD_TOTAL,
  emptyStats,
  getBadge,
  sanitizeStats,
  sameBadges,
  WAVE3_BADGE_IDS,
  WAVE3_REWARD_TOTAL,
  type BadgeId,
} from '../src/game/badges';
import { CampaignStore, type CampaignState } from '../src/game/campaignSave';
import { STORAGE_KEYS } from '../src/game/config';
import { defaultSave, sanitizeSave, SaveStore, sameSave, type SaveState } from '../src/game/save';
import { ALL_SKINS, STARTER_SKIN_ID } from '../src/game/skins';
import { t } from '../src/game/strings';

const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const TODAY = '2026-12-16';

function fresh(): SaveStore {
  return new SaveStore();
}

function syncedFresh(): SaveStore {
  const save = new SaveStore();
  save.syncBadges(null, TODAY, NOW);
  return save;
}

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${`${dt.getMonth() + 1}`.padStart(2, '0')}-${`${dt.getDate()}`.padStart(2, '0')}`;
}

function makeLevels(cleared: number, stars: number): CampaignState['levels'] {
  const levels: CampaignState['levels'] = {};
  for (let i = 1; i <= cleared; i++) levels[String(i)] = { cleared: true, stars, best: 100 };
  return levels;
}

function writeOldRaw(overrides: Record<string, unknown>, omit?: string[]): void {
  const raw = { ...defaultSave() } as Record<string, unknown>;
  for (const key of ['badges', 'badgePaid', 'stats', 'badgeMigration', 'badgeAchBackfill', ...(omit ?? [])]) delete raw[key];
  window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...raw, ...overrides }));
}

function craftBackupCode(state: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(state), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `ND1.${(hash >>> 0).toString(16).padStart(8, '0')}.${payload}`;
}

beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

// T1
describe('T1 fresh save', () => {
  it('pays 0 and stays 0 on reload, with no badge earned', () => {
    const save = fresh();
    expect(save.syncBadges(null, TODAY, NOW)).toEqual({ newly: [], changed: true });
    expect(save.checkAchievements(null, TODAY, NOW)).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.sparks).toBe(0);
    expect(save.current.badges).toEqual([]);
    expect(save.current.badgePaid).toEqual({});

    const raw = window.localStorage.getItem(STORAGE_KEYS.save);
    const reloaded = new SaveStore();
    expect(reloaded.syncBadges(null, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
    expect(reloaded.current.sparks).toBe(0);
    expect(reloaded.current.badges).toEqual([]);
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(raw);
  });
});

// T2
describe('T2 every rule boundary earns once', () => {
  function boundary(
    targetId: BadgeId,
    prepare: (save: SaveStore, campaign: CampaignStore) => void,
    cross: (save: SaveStore, campaign: CampaignStore) => void,
  ): void {
    window.localStorage.clear();
    const save = new SaveStore();
    save.syncBadges(null, TODAY, NOW);
    const campaign = new CampaignStore();
    prepare(save, campaign);
    save.checkAchievements(campaign.current, TODAY, NOW); // pay lower thresholds first
    const sparksBefore = save.current.sparks;
    cross(save, campaign);
    const reward = getBadge(targetId)!.reward ?? 0;
    const res = save.checkAchievements(campaign.current, TODAY, NOW);
    expect(res.newly, `${targetId} newly`).toContain(targetId);
    expect(res.sparks, `${targetId} reward`).toBe(reward);
    expect(save.current.sparks - sparksBefore).toBe(reward);
    expect(save.current.badgePaid[targetId]).toBe(true);
    const again = save.checkAchievements(campaign.current, TODAY, NOW);
    expect(again.newly).not.toContain(targetId);
    expect(again.sparks).toBe(0);
    expect(save.current.sparks - sparksBefore).toBe(reward);
  }

  it('covers all 5 Crate Collector boundaries', () => {
    // 41 crates x 10 skins (410): existing 31 crates plus Wave 6's 10 new crates.
    expect(ALL_SKINS.length).toBe(410);
    for (const target of [25, 50, 75, 100, 120]) {
      const id = `ach_col_${target}` as BadgeId;
      boundary(
        id,
        (save) => save.mergeWrite({ owned: ALL_SKINS.slice(0, target - 1).map((s) => s.id) }),
        (save) => save.mergeWrite({ owned: ALL_SKINS.slice(0, target).map((s) => s.id) }),
      );
    }
  });

  it('covers Campaign levels and star boundaries', () => {
    for (const target of [20, 40, 60]) {
      const id = `ach_camp_${target}` as BadgeId;
      boundary(
        id,
        (_save, campaign) => campaign.mergeWrite({ levels: makeLevels(target - 1, 0) }),
        (_save, campaign) => campaign.mergeWrite({ levels: makeLevels(target, 0) }),
      );
    }
    boundary(
      'ach_stars_90',
      (_save, campaign) => {
        const levels = makeLevels(30, 3);
        levels['30'] = { cleared: true, stars: 2, best: 100 }; // 29*3 + 2 = 89
        campaign.mergeWrite({ levels });
      },
      (_save, campaign) => campaign.mergeWrite({ levels: { '30': { cleared: true, stars: 3, best: 100 } } }),
    );
    boundary(
      'ach_stars_180',
      (_save, campaign) => {
        const levels = makeLevels(60, 3);
        levels['60'] = { cleared: true, stars: 2, best: 100 }; // 59*3 + 2 = 179
        campaign.mergeWrite({ levels });
      },
      (_save, campaign) => campaign.mergeWrite({ levels: { '60': { cleared: true, stars: 3, best: 100 } } }),
    );
  });

  it('covers Daily days claimed and daily streak boundaries', () => {
    for (const target of [1, 7, 30]) {
      const id = `ach_daily_${target}` as BadgeId;
      boundary(
        id,
        (save) => save.mergeWrite({ stats: { ...emptyStats(), dailyDaysClaimed: target - 1 } }),
        (save) => save.mergeWrite({ stats: { ...save.current.stats, dailyDaysClaimed: target } }),
      );
    }
    boundary(
      'ach_streak_30',
      (save) => save.mergeWrite({ stats: { ...emptyStats(), streakBest: 29 } }),
      (save) => save.mergeWrite({ stats: { ...save.current.stats, streakBest: 30 } }),
    );
  });

  it('covers all 4 Score boundaries', () => {
    for (const target of [1000, 5000, 10000, 25000]) {
      const suffix = target === 1000 ? '1k' : target === 5000 ? '5k' : target === 10000 ? '10k' : '25k';
      const id = `ach_score_${suffix}` as BadgeId;
      boundary(
        id,
        (save) => save.mergeWrite({ stats: { ...emptyStats(), bestScore: target - 1 } }),
        (save) => save.mergeWrite({ stats: { ...save.current.stats, bestScore: target } }),
      );
    }
  });

  it('covers all 5 Skill and Fun boundaries', () => {
    boundary(
      'ach_clean_10',
      (save) => save.mergeWrite({ stats: { ...emptyStats(), flawlessClears: 9 } }),
      (save) => save.mergeWrite({ stats: { ...save.current.stats, flawlessClears: 10 } }),
    );
    boundary(
      'ach_revive_10',
      (save) => save.mergeWrite({ stats: { ...emptyStats(), revivesUsed: 9 } }),
      (save) => save.mergeWrite({ stats: { ...save.current.stats, revivesUsed: 10 } }),
    );
    boundary(
      'ach_quick_10',
      (save) => save.mergeWrite({ stats: { ...emptyStats(), matches: 10, wins: 9, quickWins: 9 } }),
      (save) => save.mergeWrite({ stats: { ...save.current.stats, matches: 10, wins: 10, quickWins: 10 } }),
    );
    boundary(
      'ach_inf_300',
      (save) => save.mergeWrite({ stats: { ...emptyStats(), infiniteBestTime: 299 } }),
      (save) => save.mergeWrite({ stats: { ...save.current.stats, infiniteBestTime: 300 } }),
    );
    boundary(
      'ach_ticket_5',
      (save) => save.mergeWrite({ stats: { ...emptyStats(), ticketRuns: 4 } }),
      (save) => save.mergeWrite({ stats: { ...save.current.stats, ticketRuns: 5 } }),
    );
  });
});

// T3
describe('T3 backfill example', () => {
  it('pays exactly 9 badges (7 wave 2 + 2 wave 3) and 270 SPARKS once, then 0 on reload', () => {
    const levels: CampaignState['levels'] = {};
    for (let i = 1; i <= 60; i++) {
      const stars = i <= 36 ? 3 : 2; // 36*3 + 24*2 = 156
      levels[String(i)] = { cleared: true, stars, best: 100 };
    }
    window.localStorage.setItem(
      STORAGE_KEYS.campaign,
      JSON.stringify({ version: 1, levels, unlockedCosmetics: [], achievements: {}, daily: [] }),
    );
    writeOldRaw({
      best: 6200,
      sparks: 500,
      sparksAt: 123,
      owned: ALL_SKINS.slice(0, 40).map((s) => s.id),
      badges: [{ id: 'first_run', at: 10, date: '2026-12-01' }],
      badgeMigration: 1, // a wave-1 save that already ran the old migration
      stats: { bestScore: 6200 },
    });

    const save = new SaveStore();
    // Migration at load never pays and never earns new badges by itself.
    expect(save.current.sparks).toBe(500);
    expect(save.current.badges.map((b) => b.id)).toEqual(['first_run']);
    expect(save.current.badgePaid.first_run).toBe(true);
    const campaign = new CampaignStore();
    const res = save.syncBadges(campaign.current, TODAY, NOW);
    expect(res.newly).toEqual([
      'ach_col_25',
      'ach_camp_20',
      'ach_camp_40',
      'ach_camp_60',
      'ach_stars_90',
      'ach_score_1k',
      'ach_score_5k',
      // Wave 3 backfill from stored counters only: 156 campaign stars (>=15), 40 owned skins (>=30).
      'ach_star15',
      'ach_skins30',
    ]);
    expect(res.sparks).toBe(270);
    expect(save.current.sparks).toBe(770);
    expect(save.current.badges).toHaveLength(10);
    for (const id of res.newly) expect(save.current.badgePaid[id]).toBe(true);
    // Non-provable wave-2 badges stay locked and at 0.
    for (const id of ['ach_daily_1', 'ach_streak_30', 'ach_clean_10', 'ach_revive_10', 'ach_quick_10', 'ach_inf_300', 'ach_ticket_5']) {
      expect(save.current.badges.map((b) => b.id)).not.toContain(id);
    }
    expect(save.current.stats).toMatchObject({
      bestScore: 6200,
      dailyDaysClaimed: 0,
      flawlessClears: 0,
      revivesUsed: 0,
      quickWins: 0,
      infiniteBestTime: 0,
      ticketRuns: 0,
    });

    expect(save.syncBadges(campaign.current, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
    expect(save.current.sparks).toBe(770);

    // Reload: no second payout.
    const reloaded = new SaveStore();
    const reloadedCampaign = new CampaignStore();
    expect(reloaded.current.sparks).toBe(770);
    expect(reloaded.syncBadges(reloadedCampaign.current, TODAY, NOW + 2)).toEqual({ newly: [], changed: false });
    expect(reloaded.current.sparks).toBe(770);
  });
});

// T4
describe('T4 old save stats and idempotent migration', () => {
  it('gives 9 new stats at 0 except streakBest seeded, with no badge and no SPARKS paid', () => {
    const hub = {
      claims: [],
      streak: 30,
      lastStreakDate: '2026-12-16',
      activity: { level: '', crate: '', quick: '' },
    };
    writeOldRaw(
      {
        best: 0,
        sparks: 88,
        sparksAt: 77,
        daily: [],
        dailyHub: hub,
        stats: { runs: 0, streak: 0, bestStreak: 0, lastPlayDate: '', matches: 0, wins: 0, sparksEarned: 0 },
      },
      ['badges', 'badgePaid', 'badgeMigration', 'badgeAchBackfill'],
    );
    const save = new SaveStore();
    expect(save.current.badges).toEqual([]);
    expect(save.current.badgePaid).toEqual({});
    expect(save.current.sparks).toBe(88);
    expect(save.current.stats.bestScore).toBe(0);
    expect(save.current.stats.dailyDaysClaimed).toBe(0);
    expect(save.current.stats.lastDailyClaimDay).toBe('');
    expect(save.current.stats.streakBest).toBe(30);
    expect(save.current.stats.flawlessClears).toBe(0);
    expect(save.current.stats.revivesUsed).toBe(0);
    expect(save.current.stats.quickWins).toBe(0);
    expect(save.current.stats.infiniteBestTime).toBe(0);
    expect(save.current.stats.ticketRuns).toBe(0);
    expect(save.current.badgeMigration).toBe(0);
    expect(save.current.badgeAchBackfill).toBe(0);

    // Wave-2 backfill never pays the seeded streak (ach_streak_30 stays locked). Wave 3
    // reads the stored streakBest counter (30) itself and pays ach_streak7 + ach_streak28 once.
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res.newly).toEqual(['ach_streak7', 'ach_streak28']);
    expect(res.sparks).toBe(120);
    expect(save.current.sparks).toBe(208);
    expect(save.current.badges.map((b) => b.id)).not.toContain('ach_streak_30');
    expect(save.current.badgeWave3Backfill).toBe(1);

    // Migration is idempotent across sanitize, storage and reload.
    const again = sanitizeSave(save.current);
    expect(again.stats).toEqual(save.current.stats);
    expect(again.badges).toEqual(save.current.badges);
    expect(again.badgePaid).toEqual(save.current.badgePaid);
    const raw = window.localStorage.getItem(STORAGE_KEYS.save);
    const reloaded = new SaveStore();
    expect(reloaded.current.stats).toEqual(save.current.stats);
    expect(reloaded.syncBadges(null, TODAY, NOW + 1)).toEqual({ newly: [], changed: false });
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(raw);
    expect(reloaded.current.sparks).toBe(208);
    expect(sanitizeStats(undefined, 30).streakBest).toBe(30);
  });

  it('old earned badges are marked paid at load with no SPARKS and no new badge', () => {
    writeOldRaw({
      sparks: 600,
      sparksAt: 321,
      badges: [
        { id: 'first_run', at: 10, date: '2026-12-01' },
        { id: 'level_10', at: 20, date: '2026-12-02' },
      ],
    });
    const save = new SaveStore();
    expect(save.current.sparks).toBe(600);
    expect(save.current.sparksAt).toBe(321);
    expect(save.current.badgePaid).toEqual({ first_run: true, level_10: true });
    expect(save.current.badges.map((b) => b.id)).toEqual(['first_run', 'level_10']);
  });
});

// T5
describe('T5 reset double-pay guards', () => {
  it('KEEP reset keeps badges and badgePaid; re-reaching a threshold pays 0; full reset clears all together', () => {
    const save = syncedFresh();
    save.mergeWrite({ owned: ALL_SKINS.slice(0, 25).map((s) => s.id), stats: { ...emptyStats(), bestScore: 1000 } });
    const first = save.checkAchievements(null, TODAY, NOW);
    expect(first.newly).toEqual(expect.arrayContaining(['ach_col_25', 'ach_score_1k']));
    expect(first.sparks).toBe(40);
    const beforeSparks = save.current.sparks;
    const paid = { ...save.current.badgePaid };

    const kept = save.resetProgress(false);
    expect(kept.badges.map((b) => b.id)).toEqual(expect.arrayContaining(['ach_col_25', 'ach_score_1k']));
    expect(kept.badgePaid).toEqual(paid);
    expect(kept.sparks).toBe(beforeSparks);
    expect(kept.stats).toEqual(emptyStats());

    // Re-reach both thresholds: rule true, badges already earned/paid -> 0 SPARKS.
    save.mergeWrite({ stats: { ...emptyStats(), bestScore: 1000 } });
    const again = save.checkAchievements(null, TODAY, NOW + 10);
    expect(again.sparks).toBe(0);
    expect(again.newly).toEqual([]);
    expect(save.current.sparks).toBe(beforeSparks);

    // Full reset clears badgePaid together with SPARKS and stats, never partially.
    const full = save.resetProgress(true);
    expect(full.badges).toEqual([]);
    expect(full.badgePaid).toEqual({});
    expect(full.sparks).toBe(0);
    expect(full.stats).toEqual(emptyStats());
    save.syncBadges(null, TODAY, NOW + 20);
    save.mergeWrite({ owned: ALL_SKINS.slice(0, 25).map((s) => s.id) });
    const freshAgain = save.checkAchievements(null, TODAY, NOW + 30);
    expect(freshAgain.newly).toContain('ach_col_25');
    expect(freshAgain.sparks).toBe(20);
  });
});

// T6
describe('T6 backup import double-pay guard', () => {
  it('marks imported earned badges paid with 0 SPARKS, unions badgePaid and pays 0 when imported twice', () => {
    const importedState = {
      ...defaultSave(),
      sparks: 50,
      sparksAt: 111,
      owned: ALL_SKINS.slice(0, 25).map((s) => s.id),
      badges: [{ id: 'ach_col_25', at: 100, date: '2026-12-01' }],
      badgePaid: {},
      stats: emptyStats(),
      badgeMigration: 1,
      badgeAchBackfill: 1,
    };
    const code = craftBackupCode(importedState);
    expect(importSaveCode(code).ok).toBe(true);
    const afterFirst = new SaveStore().current;
    expect(afterFirst.badgePaid.ach_col_25).toBe(true);
    expect(afterFirst.badges.map((b) => b.id)).toContain('ach_col_25');
    // Rule is true (25 owned), but the imported earned badge is already paid: 0 SPARKS.
    expect(afterFirst.sparks).toBe(50);

    const paidBefore = { ...afterFirst.badgePaid };
    expect(importSaveCode(code).ok).toBe(true);
    const afterSecond = new SaveStore().current;
    expect(afterSecond.sparks).toBe(50);
    expect(afterSecond.badgePaid).toEqual(paidBefore);
    expect(afterSecond.badges.map((b) => b.id).filter((id) => id === 'ach_col_25')).toHaveLength(1);
  });
});

// T7
describe('T7 DEV codes never pay or call checkAchievements', () => {
  it('all cheats leave badgePaid and badges untouched, do not call checkAchievements and never pay SPARKS', () => {
    const spy = vi.spyOn(SaveStore.prototype, 'checkAchievements');
    const save = new SaveStore();
    save.mergeWrite({ sparks: 10 });
    const sparksBefore = new SaveStore().current.sparks;

    for (const code of ['ALLSKINS', 'UNLOCKALL', 'STARS25', 'SPARKS500']) {
      expect(applyCheatCode(code).ok, code).toBe(true);
    }
    expect(spy).not.toHaveBeenCalled();
    const after = new SaveStore().current;
    expect(after.sparks).toBe(sparksBefore + 500);
    expect(after.badges).toEqual([]);
    expect(after.badgePaid).toEqual({});

    // A later normal load/sync does not backfill wave-2 badges from cheated data either.
    const campaign = new CampaignStore();
    const res = new SaveStore().syncBadges(campaign.current, TODAY, NOW);
    expect(res.newly.filter((id) => id.startsWith('ach_'))).toEqual([]);
    expect(new SaveStore().current.sparks).toBe(sparksBefore + 500);
    expect(spy).not.toHaveBeenCalled();
  });
});

// T8
describe('T8 stat increments and clamps', () => {
  it('dailyDaysClaimed increments at most once per local date through the login track', () => {
    const save = syncedFresh();
    expect(save.claimLoginTrack('2026-12-01', 1000).ok).toBe(true);
    expect(save.current.stats.dailyDaysClaimed).toBe(1);
    expect(save.current.stats.lastDailyClaimDay).toBe('2026-12-01');
    save.dailyMark('level', '2026-12-01');
    save.dailyClaim('challenge', '2026-12-01', 1, 1001);
    expect(save.current.stats.dailyDaysClaimed).toBe(1);
    expect(save.claimLoginTrack('2026-12-01', 1002).ok).toBe(false);
    expect(save.current.stats.dailyDaysClaimed).toBe(1);
    expect(save.claimLoginTrack('2026-12-02', 1003).ok).toBe(true);
    expect(save.current.stats.dailyDaysClaimed).toBe(2);
    // A missed day stays open and never resets the counter.
    expect(save.claimLoginTrack('2026-12-05', 1004).ok).toBe(true);
    expect(save.current.stats.dailyDaysClaimed).toBe(3);
  });

  it('flawlessClears increments only on a flawless campaign clear and clamps', () => {
    const save = syncedFresh();
    const campaign = new CampaignStore();
    save.completeCampaignClear(campaign.current, { score: 100, flawless: true, countRun: true, today: TODAY, now: NOW });
    expect(save.current.stats.flawlessClears).toBe(1);
    save.completeCampaignClear(campaign.current, { score: 100, flawless: false, countRun: true, today: TODAY, now: NOW });
    expect(save.current.stats.flawlessClears).toBe(1);
    save.completeCampaignFail(campaign.current, { score: 10, countRun: true, today: TODAY, now: NOW });
    expect(save.current.stats.flawlessClears).toBe(1);
    save.mergeWrite({ stats: { ...save.current.stats, flawlessClears: 9 } });
    save.completeCampaignClear(campaign.current, { score: 100, flawless: true, countRun: true, today: TODAY, now: NOW });
    expect(save.current.badges.map((b) => b.id)).toContain('ach_clean_10');
    const reset = save.resetProgress(false);
    expect(reset.stats.flawlessClears).toBe(0);
  });

  it('ticketRuns increments only through result/run-end events, never through time/quit stats', () => {
    const save = syncedFresh();
    save.noteInfiniteTime(120, null, TODAY, NOW);
    expect(save.current.stats.ticketRuns).toBe(0);
    save.noteMatch(false, TODAY, null, NOW, { ticketRun: false });
    expect(save.current.stats.ticketRuns).toBe(0);
    save.noteRun(TODAY, null, NOW, { ticketRun: true });
    expect(save.current.stats.ticketRuns).toBe(1);
    save.noteMatch(true, TODAY, null, NOW, { ticketRun: true });
    expect(save.current.stats.ticketRuns).toBe(2);
    save.completeCampaignFail(null, { ticketRun: true, today: TODAY, now: NOW });
    expect(save.current.stats.ticketRuns).toBe(3);
    save.noteTicketRun(null, TODAY, NOW);
    expect(save.current.stats.ticketRuns).toBe(4);
    save.noteTicketRun(null, TODAY, NOW);
    expect(save.current.badges.map((b) => b.id)).toContain('ach_ticket_5');
    save.noteTicketRun(null, TODAY, NOW);
    expect(save.current.stats.ticketRuns).toBe(6);
  });

  it('infiniteBestTime and bestScore are max-only across run, campaign and matches', () => {
    const save = syncedFresh();
    expect(save.noteInfiniteTime(120, null, TODAY, NOW)).toMatchObject({ changed: true, newly: [] });
    expect(save.current.stats.infiniteBestTime).toBe(120);
    expect(save.noteInfiniteTime(80, null, TODAY, NOW)).toEqual({ newly: [], sparks: 0, changed: false });
    expect(save.current.stats.infiniteBestTime).toBe(120);
    expect(save.noteInfiniteTime(299, null, TODAY, NOW).changed).toBe(true);
    const at300 = save.noteInfiniteTime(300, null, TODAY, NOW);
    expect(at300.newly).toContain('ach_inf_300');
    expect(at300.sparks).toBe(40);
    expect(save.current.stats.infiniteBestTime).toBe(300);

    const commit1 = save.commitRun(4500, 0, TODAY, { durationSeconds: 200, now: NOW });
    expect(commit1.newly).toContain('ach_score_1k');
    expect(save.current.stats.bestScore).toBe(4500);
    expect(save.current.stats.infiniteBestTime).toBe(300); // 200 is lower than 300
    const campaign = new CampaignStore();
    save.completeCampaignClear(campaign.current, { score: 5200, countRun: true, today: TODAY, now: NOW });
    expect(save.current.stats.bestScore).toBe(5200);
    save.noteMatch(true, TODAY, null, NOW, { score: 1000 });
    expect(save.current.stats.bestScore).toBe(5200);
    save.noteMatch(true, TODAY, null, NOW, { score: 11000 });
    expect(save.current.stats.bestScore).toBe(11000);
    expect(save.current.badges.map((b) => b.id)).toEqual(expect.arrayContaining(['ach_score_1k', 'ach_score_5k', 'ach_score_10k']));
  });

  it('clamps negative and junk stat input to >= 0 defaults', () => {
    const stats = sanitizeStats({
      runs: -1, streak: -2, bestStreak: -3, matches: -4, wins: -5, sparksEarned: -6,
      bestScore: -7, dailyDaysClaimed: -8, lastDailyClaimDay: 'nope', streakBest: -9,
      flawlessClears: -10, revivesUsed: -11, quickWins: -12, infiniteBestTime: -13, ticketRuns: -14,
    });
    expect(stats).toEqual(emptyStats());
  });
});

// T9
describe('T9 one save per event with SPARKS delta equal to event badges', () => {
  function countMainWrites(): { stop: () => number } {
    const spy = vi.spyOn(SaveStore.prototype as unknown as { persist: (...args: unknown[]) => unknown }, 'persist');
    return {
      stop: () => {
        const calls = spy.mock.calls.length;
        spy.mockRestore();
        return calls;
      },
    };
  }

  it('checkAchievements writes one save and adds exactly the badges SPARKS', () => {
    const save = syncedFresh();
    save.mergeWrite({ stats: { ...emptyStats(), bestScore: 25000, dailyDaysClaimed: 30 } });
    const before = save.current.sparks;
    const counter = countMainWrites();
    const res = save.checkAchievements(null, TODAY, NOW);
    const writes = counter.stop();
    expect(writes).toBe(1);
    expect(res.newly).toEqual(expect.arrayContaining(['ach_daily_1', 'ach_daily_7', 'ach_daily_30', 'ach_score_1k', 'ach_score_25k']));
    expect(res.sparks).toBe(20 + 30 + 50 + 20 + 30 + 50 + 80); // daily 100 + score 180
    expect(save.current.sparks - before).toBe(res.sparks);
    expect(save.current.badgePaid.ach_score_25k).toBe(true);

    const counter2 = countMainWrites();
    expect(save.checkAchievements(null, TODAY, NOW)).toEqual({ newly: [], sparks: 0, changed: false });
    const writes2 = counter2.stop();
    expect(writes2).toBe(0);
  });

  it('noteMatch crossing Duelist writes one save and pays exactly 40 SPARKS', () => {
    const save = syncedFresh();
    save.mergeWrite({ stats: { ...emptyStats(), matches: 10, wins: 9, quickWins: 9 } });
    save.checkAchievements(null, TODAY, NOW);
    const before = save.current.sparks;
    const counter = countMainWrites();
    const res = save.noteMatch(true, TODAY, null, NOW);
    const writes = counter.stop();
    expect(writes).toBe(1);
    expect(res.newly).toEqual(expect.arrayContaining(['wins_10', 'ach_quick_10']));
    expect(res.sparks).toBe(40);
    expect(save.current.sparks - before).toBe(40);
  });

  it('noteInfiniteTime crossing 300 s writes one save and pays exactly 40 SPARKS', () => {
    const save = syncedFresh();
    save.mergeWrite({ stats: { ...emptyStats(), infiniteBestTime: 299 } });
    save.checkAchievements(null, TODAY, NOW);
    const before = save.current.sparks;
    const counter = countMainWrites();
    const res = save.noteInfiniteTime(300, null, TODAY, NOW);
    const writes = counter.stop();
    expect(writes).toBe(1);
    expect(res.newly).toEqual(expect.arrayContaining(['ach_inf_300']));
    expect(res.sparks).toBe(40);
    expect(save.current.sparks - before).toBe(40);
  });

  it('login track claim and commitRun each write one save with exact SPARKS', () => {
    const save = syncedFresh();
    const before = save.current.sparks;
    const counter = countMainWrites();
    const out = save.claimLoginTrack(TODAY, NOW);
    const writes = counter.stop();
    expect(out.ok).toBe(true);
    expect(writes).toBe(1);
    expect(out.reward).toBe(50);
    expect(out.sparks).toBe(50);
    expect(out.badgeSparks).toBe(0);
    expect(save.current.sparks - before).toBe(50);

    window.localStorage.clear();
    const runner = syncedFresh();
    const start = runner.current.sparks;
    const counter2 = countMainWrites();
    const result = runner.commitRun(1000, 0, TODAY, { now: NOW });
    const writes2 = counter2.stop();
    expect(writes2).toBe(1);
    expect(result.newly).toContain('ach_score_1k');
    expect(result.badgeSparks).toBe(20);
    expect(runner.current.sparks - start).toBe((result.sparks ?? 0) + 20);
  });
});

// T10
describe('T10 catalogue totals and EN/ZH parity', () => {
  it('has 23 wave-2 ids (1030 SPARKS), 21 wave-3 ids (1115 SPARKS), 25 wave-4 ids (1450 SPARKS), 3595 total and full EN/ZH strings for all 115 badges', () => {
    const wave2 = BADGES.filter((b) => b.id.startsWith('ach_') && !WAVE3_BADGE_IDS.includes(b.id));
    const wave3 = BADGES.filter((b) => WAVE3_BADGE_IDS.includes(b.id));
    const wave4 = BADGES.filter((b) => b.id.startsWith('w4_'));
    expect(wave2).toHaveLength(23);
    expect(wave3).toHaveLength(21);
    expect(wave4).toHaveLength(25);
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(115);
    expect(wave2.reduce((sum, b) => sum + (b.reward ?? 0), 0)).toBe(1030);
    expect(wave3.reduce((sum, b) => sum + (b.reward ?? 0), 0)).toBe(1115);
    expect(wave4.reduce((sum, b) => sum + (b.reward ?? 0), 0)).toBe(1450);
    expect(WAVE3_REWARD_TOTAL).toBe(1115);
    expect(BADGE_REWARD_TOTAL).toBe(4995);
    expect(BADGES).toHaveLength(115);
    for (const def of [...wave2, ...wave3, ...wave4]) {
      for (const suffix of ['name', 'rule']) {
        const key = `badge.${def.id}.${suffix}`;
        const en = t(key);
        const zh = t(key, 'zh');
        expect(en, `${key} EN`).not.toBe(key);
        expect(zh, `${key} ZH`).not.toBe(key);
        expect(en.length).toBeGreaterThan(0);
        expect(zh.length).toBeGreaterThan(0);
        expect(en).not.toBe(zh);
        expect(zh).toMatch(/[\u4e00-\u9fff]/);
      }
    }
    expect(BADGE_GROUPS.slice(4).map((g) => g.labelZh)).toEqual(['收集里程碑', '战役与星星', '每日习惯', '分数', '技巧与乐趣']);
  });
});

// T11 / T12
describe('T11-T12 merge, sameSave and reset guard integrity', () => {
  it('sameSave detects badgePaid and new stat changes', () => {
    const a = syncedFresh().current;
    const b: SaveState = { ...a, badgeAchBackfill: 1 };
    expect(sameSave(a, b)).toBe(true);
    expect(sameSave(a, { ...a, badgePaid: { ach_col_25: true } })).toBe(false);
    expect(sameSave(a, { ...a, stats: { ...a.stats, bestScore: 1 } })).toBe(false);
    expect(sameSave(a, { ...a, stats: { ...a.stats, ticketRuns: 1 } })).toBe(false);
    expect(sameSave(a, { ...a, stats: { ...a.stats, hazardsDodged: 1 } })).toBe(false);
    expect(sameSave(a, { ...a, badgeWave3Backfill: 0 })).toBe(false);
    expect(sameBadges(a.badges, b.badges)).toBe(true);
  });

  it('export/import round-trip of a paid save preserves badgePaid and pays nothing', () => {
    const save = syncedFresh();
    save.mergeWrite({ owned: ALL_SKINS.slice(0, 25).map((s) => s.id) });
    const earned = save.checkAchievements(null, TODAY, NOW);
    expect(earned.sparks).toBe(20);
    const before = sanitizeSave(new SaveStore().current);
    const code = encodeSaveCode();
    window.localStorage.clear();
    expect(importSaveCode(code).ok).toBe(true);
    const after = new SaveStore().current;
    expect(after.sparks).toBe(before.sparks);
    expect(after.badgePaid).toEqual(before.badgePaid);
    expect(after.badges).toEqual(before.badges);
    expect(after.stats).toEqual(before.stats);
    expect(importSaveCode(code).ok).toBe(true);
    expect(new SaveStore().current.sparks).toBe(before.sparks);
    expect(sameSave(sanitizeSave(new SaveStore().current), before)).toBe(true);
  });
});
