import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { applyCheatCode } from '../src/cheats';
import { STORAGE_KEYS } from '../src/game/config';
import {
  emptyDailyHub,
  homeStreakLine,
  mondayWeekKey,
  mondayWeekKeyAt,
  rolloverDailyHub,
  streakSaveLine,
  type DailyHubState,
} from '../src/game/daily';
import { defaultSave, SaveStore, sanitizeSave, type SaveState } from '../src/game/save';
import {
  SEASON_TEXT,
  SEASON_TIERS,
  claimableSeasonRewards,
  freshSeason,
  parseServerSeasonScore,
  reconcileSeason,
  seasonDaysLeft,
  seasonDaysText,
  seasonIndex,
  seasonPointsText,
  type SeasonState,
} from '../src/game/season';

class MemoryStorage {
  private readonly map = new Map<string, string>();
  saveWrites = 0;
  backupWrites = 0;
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
    this.saveWrites = 0;
    this.backupWrites = 0;
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    if (key === STORAGE_KEYS.save) this.saveWrites++;
    if (key === STORAGE_KEYS.saveBackup) this.backupWrites++;
    this.map.set(key, String(value));
  }
}

const storage = new MemoryStorage();
(globalThis as unknown as { window: unknown }).window = { localStorage: storage };

const MON = '2026-12-14';
const TUE = '2026-12-15';
const WED = '2026-12-16';
const THU = '2026-12-17';

function stored(): SaveState {
  return sanitizeSave(JSON.parse(storage.getItem(STORAGE_KEYS.save) as string));
}

function hubWith(overrides: Partial<DailyHubState> = {}): DailyHubState {
  return {
    ...emptyDailyHub(),
    streak: 3,
    lastStreakDate: MON,
    date: MON,
    activity: { level: MON, crate: MON, quick: MON },
    ...overrides,
  };
}

beforeEach(() => {
  storage.clear();
});

describe('streak rollover gap rules', () => {
  it('gap 0 and a clock moved backwards do nothing', () => {
    const same = hubWith({ saveWeek: MON, graceUsed: true });
    expect(rolloverDailyHub(same, MON, mondayWeekKey(MON))).toEqual({ changed: false, reset: false, graceApplied: false });
    expect(same).toEqual(hubWith({ saveWeek: MON, graceUsed: true }));

    const back = hubWith({ date: WED, saveWeek: MON, graceUsed: true });
    expect(rolloverDailyHub(back, TUE, mondayWeekKey(TUE))).toEqual({ changed: false, reset: false, graceApplied: false });
    expect(back.date).toBe(WED);
    expect(back.streak).toBe(3);
    expect(back.graceUsed).toBe(true);
  });

  it('gap 1 resets day flags and quest progress, keeps the streak and clears graceUsed', () => {
    const hub = hubWith({ saveWeek: MON, graceUsed: true });
    const res = rolloverDailyHub(hub, TUE, mondayWeekKey(TUE));
    expect(res).toEqual({ changed: true, reset: false, graceApplied: false });
    expect(hub.activity).toEqual({ level: '', crate: '', quick: '' });
    expect(hub.streak).toBe(3);
    expect(hub.date).toBe(TUE);
    expect(hub.graceUsed).toBe(false);
    expect(hub.saveWeek).toBe(MON);
  });

  it('gap 2 with a free save keeps the streak, marks this Monday and sets graceUsed', () => {
    const hub = hubWith();
    const res = rolloverDailyHub(hub, WED, mondayWeekKey(WED));
    expect(res).toEqual({ changed: true, reset: false, graceApplied: true });
    expect(hub.streak).toBe(3);
    expect(hub.date).toBe(WED);
    expect(hub.saveWeek).toBe(MON);
    expect(hub.graceUsed).toBe(true);
    expect(hub.activity).toEqual({ level: '', crate: '', quick: '' });
  });

  it('gap 2 with the save already used this week resets the streak and graceUsed', () => {
    const hub = hubWith({ date: TUE, lastStreakDate: MON, saveWeek: MON, graceUsed: false });
    const res = rolloverDailyHub(hub, THU, mondayWeekKey(THU));
    expect(res).toEqual({ changed: true, reset: true, graceApplied: false });
    expect(hub.streak).toBe(0);
    expect(hub.graceUsed).toBe(false);
    expect(hub.date).toBe(THU);
    expect(hub.saveWeek).toBe(MON);
    expect(hub.activity).toEqual({ level: '', crate: '', quick: '' });
    // Not a "kept" line after a reset.
    expect(streakSaveLine(hub, mondayWeekKey(THU)).en).toBe(
      'Save used this week. A missed day will reset the streak.',
    );
  });

  it('gap 3+ resets the streak and does not consume the save', () => {
    for (const saveWeek of ['', MON]) {
      const hub = hubWith({ date: TUE, saveWeek, graceUsed: saveWeek === MON });
      const res = rolloverDailyHub(hub, '2026-12-19', mondayWeekKey('2026-12-19'));
      expect(res).toEqual({ changed: true, reset: true, graceApplied: false });
      expect(hub.streak).toBe(0);
      expect(hub.graceUsed).toBe(false);
      expect(hub.saveWeek).toBe(saveWeek);
      expect(hub.activity).toEqual({ level: '', crate: '', quick: '' });
    }
  });

  it('rolls the Monday week key across a year boundary', () => {
    expect(mondayWeekKey('2027-01-01')).toBe('2026-12-28');
    expect(mondayWeekKey('2027-01-03')).toBe('2026-12-28');
    expect(mondayWeekKey('2027-01-04')).toBe('2027-01-04');
    expect(mondayWeekKeyAt(new Date(2027, 0, 3, 12, 0, 0).getTime())).toBe('2026-12-28');
    expect(mondayWeekKeyAt(new Date(2027, 0, 4, 12, 0, 0).getTime())).toBe('2027-01-04');

    // Save spent in the week of Mon 2026-12-28 still blocks a reset in that same week...
    const sameWeek = hubWith({ date: '2026-12-31', lastStreakDate: '2026-12-31', saveWeek: '2026-12-28' });
    const same = rolloverDailyHub(sameWeek, '2027-01-02', mondayWeekKey('2027-01-02'));
    expect(same).toEqual({ changed: true, reset: true, graceApplied: false });
    expect(sameWeek.streak).toBe(0);

    // ...but Monday 2027-01-04 is a new week, so the save is ready again.
    const newWeek = hubWith({ date: '2027-01-03', lastStreakDate: '2027-01-03', saveWeek: '2026-12-28', streak: 2 });
    const fresh = rolloverDailyHub(newWeek, '2027-01-05', mondayWeekKey('2027-01-05'));
    expect(fresh).toEqual({ changed: true, reset: false, graceApplied: true });
    expect(newWeek.saveWeek).toBe('2027-01-04');
    expect(newWeek.streak).toBe(2);
    expect(newWeek.graceUsed).toBe(true);
  });

  it('a bonus claim caps streak at 7, clears graceUsed and leaves saveWeek unchanged', () => {
    const store = new SaveStore();
    const now = new Date(2026, 11, 15, 12).getTime();
    const week = mondayWeekKeyAt(now);
    store.mergeWrite({
      dailyHub: {
        ...emptyDailyHub(),
        streak: 7,
        date: TUE,
        lastStreakDate: MON,
        saveWeek: week,
        graceUsed: true,
        claims: [],
      },
    });
    const out = store.dailyClaim('sparks', TUE, 1, now);
    expect(out.ok).toBe(true);
    expect(out.streak).toBe(7);
    expect(out.sparks).toBe(80);
    expect(store.current.dailyHub.streak).toBe(7);
    expect(store.current.dailyHub.graceUsed).toBe(false);
    expect(store.current.dailyHub.saveWeek).toBe(week);
  });
});

describe('streak save lines', () => {
  it('shows ready, just-used and spent-not-yet-used lines in EN and zh', () => {
    expect(streakSaveLine(hubWith(), MON)).toEqual({
      en: '1 streak save ready this week.',
      zh: '本周有 1 次连胜保护。',
    });
    expect(streakSaveLine(hubWith({ saveWeek: MON, graceUsed: true }), MON)).toEqual({
      en: 'A missed day kept your streak.',
      zh: '漏签 1 天，连胜保留。',
    });
    expect(streakSaveLine(hubWith({ saveWeek: MON, graceUsed: false }), MON)).toEqual({
      en: 'Save used this week. A missed day will reset the streak.',
      zh: '本周保护已用。再漏签会重置连胜。',
    });
  });

  it('home numbers for streak 0/1/6/7/10', () => {
    expect(homeStreakLine(0)).toEqual({ en: 'Start a streak today.', zh: '今天开始连胜。' });
    expect(homeStreakLine(1)).toEqual({
      en: 'Day 1 streak. Next: +20 SPARKS.',
      zh: '连胜第 1 天，下次 +20 火花。',
    });
    expect(homeStreakLine(6)).toEqual({
      en: 'Day 6 streak. Next: +80 SPARKS.',
      zh: '连胜第 6 天，下次 +80 火花。',
    });
    expect(homeStreakLine(7)).toEqual({
      en: 'Day 7 streak. Next: +80 SPARKS.',
      zh: '连胜第 7 天，下次 +80 火花。',
    });
    expect(homeStreakLine(10)).toEqual({
      en: 'Day 10 streak. Next: +80 SPARKS.',
      zh: '连胜第 10 天，下次 +80 火花。',
    });
  });
});

describe('streak save save migration and cheats', () => {
  it('old save missing saveWeek/season migrates with 0 SPARKS, untouched progress and is idempotent', () => {
    const base = defaultSave() as unknown as Record<string, unknown>;
    const oldHub = {
      claims: [{ id: 'sparks', date: '2026-12-10', at: 100 }],
      streak: 4,
      lastStreakDate: '2026-12-10',
      activity: { level: '2026-12-10', crate: '', quick: '' },
    };
    const old = { ...base, best: 8800, sparks: 640, dailyHub: oldHub };
    delete old.season;
    storage.setItem(STORAGE_KEYS.save, JSON.stringify(old));

    const first = new SaveStore();
    expect(first.current.sparks).toBe(640);
    expect(first.current.best).toBe(8800);
    expect(first.current.dailyHub.streak).toBe(4);
    expect(first.current.dailyHub.claims).toHaveLength(1);
    expect(first.current.dailyHub.saveWeek).toBe('');
    expect(first.current.dailyHub.graceUsed).toBe(false);
    const currentId = seasonIndex(Date.now());
    expect(first.current.season).toEqual({
      id: currentId,
      pts: 0,
      claimed: [false, false, false, false, false, false],
      newSeen: false,
    });
    expect(first.hasSeasonResetNotice()).toBe(true);
    const once = storage.getItem(STORAGE_KEYS.save);

    const second = new SaveStore();
    expect(second.current.sparks).toBe(640);
    expect(second.current.dailyHub.streak).toBe(4);
    expect(second.current.dailyHub.saveWeek).toBe('');
    expect(second.current.season).toEqual(first.current.season);
    expect(second.hasSeasonResetNotice()).toBe(true);
    expect(storage.getItem(STORAGE_KEYS.save)).toBe(once);
  });

  it('DEV SPARKS cheat leaves streak fields, saveWeek, graceUsed and date alone', () => {
    const store = new SaveStore();
    store.mergeWrite({
      dailyHub: {
        ...hubWith(),
        saveWeek: MON,
        graceUsed: true,
      },
    });
    const before = JSON.parse(JSON.stringify(store.current.dailyHub)) as DailyHubState;
    expect(applyCheatCode('SPARKS50000').ok).toBe(true);
    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBeGreaterThanOrEqual(50000);
    expect(reloaded.current.dailyHub).toEqual(before);
    expect(reloaded.current.season.pts).toBe(0);
  });
});

describe('season index and day text', () => {
  // UTC+8 noon on each calendar date.
  const atUtc8 = (y: number, m: number, d: number, hour = 12): number => Date.UTC(y, m - 1, d, hour - 8);

  it('computes the index and text at 2026-01-05, 2026-02-01, 2026-02-02 and 2026-12-16', () => {
    const jan5 = atUtc8(2026, 1, 5);
    expect(seasonIndex(jan5)).toBe(0);
    expect(seasonDaysLeft(jan5)).toBe(28);
    expect(seasonDaysText(seasonDaysLeft(jan5))).toEqual({
      en: 'Season ends in 28 days',
      zh: '赛季还剩 28 天结束',
    });

    const feb1 = atUtc8(2026, 2, 1);
    expect(seasonIndex(feb1)).toBe(0);
    expect(seasonDaysLeft(feb1)).toBe(1);
    expect(seasonDaysText(seasonDaysLeft(feb1))).toEqual({
      en: 'Season ends tomorrow',
      zh: '赛季明天结束',
    });

    const feb2 = Date.UTC(2026, 1, 1, 16, 0, 0); // 2026-02-02 00:00 UTC+8 exact boundary
    expect(seasonIndex(feb2)).toBe(1);
    expect(seasonDaysLeft(feb2)).toBe(28);
    expect(seasonDaysText(seasonDaysLeft(feb2))).toEqual({
      en: 'Season ends in 28 days',
      zh: '赛季还剩 28 天结束',
    });

    const dec16 = atUtc8(2026, 12, 16);
    expect(seasonIndex(dec16)).toBe(12);
    expect(seasonDaysLeft(dec16)).toBe(19);
    expect(seasonDaysText(seasonDaysLeft(dec16))).toEqual({
      en: 'Season ends in 19 days',
      zh: '赛季还剩 19 天结束',
    });

    expect(seasonDaysText(0)).toEqual({ en: 'Season ends today', zh: '赛季今天结束' });
    expect(seasonDaysText(1)).toEqual({ en: 'Season ends tomorrow', zh: '赛季明天结束' });
    expect(seasonPointsText(50)).toEqual({ en: '50 pts', zh: '50 分' });
  });
});

describe('season save, migration and claims', () => {
  const now = Date.now();
  const currentId = seasonIndex(now);
  const allUnclaimed = [false, false, false, false, false, false];

  function setSeason(season: SeasonState, sparks = 0): void {
    const save: SaveState = { ...defaultSave(), sparks, season };
    storage.setItem(STORAGE_KEYS.save, JSON.stringify(save));
  }

  it('active season reset on old save pays 0 SPARKS, shows the notice once and is idempotent', () => {
    setSeason({ id: currentId - 1, pts: 1600, claimed: [true, true, true, true, true, true], newSeen: true }, 77);
    const store = new SaveStore();
    expect(store.current.sparks).toBe(77);
    expect(store.current.season).toEqual({ id: currentId, pts: 0, claimed: allUnclaimed, newSeen: false });
    expect(store.hasSeasonResetNotice()).toBe(true);
    const main = storage.getItem(STORAGE_KEYS.save);

    const again = new SaveStore();
    expect(again.current.sparks).toBe(77);
    expect(again.current.season).toEqual(store.current.season);
    expect(storage.getItem(STORAGE_KEYS.save)).toBe(main);
    // No rewards are due in the fresh season, and the reset never pays SPARKS.
    const claim = again.claimSeasonRewards(now);
    expect(claim.ok).toBe(false);
    expect(claim.sparks).toBe(0);
    expect(again.current.sparks).toBe(77);

    // Marking the notice seen persists newSeen=true and clears the pending flag once.
    again.markSeasonResetSeen();
    expect(again.hasSeasonResetNotice()).toBe(false);
    expect(again.current.season.newSeen).toBe(true);
    const seenMain = storage.getItem(STORAGE_KEYS.save);
    expect(new SaveStore().hasSeasonResetNotice()).toBe(false);
    expect(storage.getItem(STORAGE_KEYS.save)).toBe(seenMain);
  });

  it('first install starts in the current season with newSeen false and no reset line', () => {
    const store = new SaveStore();
    expect(store.current.season).toEqual({
      id: currentId,
      pts: 0,
      claimed: allUnclaimed,
      newSeen: false,
    });
    expect(store.hasSeasonResetNotice()).toBe(false);
    expect(stored().season.id).toBe(currentId);
  });

  it('clock moved back keeps the saved season and points', () => {
    const future: SeasonState = {
      id: currentId + 5,
      pts: 320,
      claimed: [true, false, false, false, false, false],
      newSeen: true,
    };
    setSeason(future, 12);
    const store = new SaveStore();
    expect(store.current.season).toEqual(future);
    expect(store.hasSeasonResetNotice()).toBe(false);
    expect(reconcileSeason(future, now)).toEqual({ season: future, reset: false });
    const synced = store.syncSeason(now);
    expect(synced).toEqual({ changed: false, reset: false });
    expect(store.current.season).toEqual(future);
    expect(store.current.sparks).toBe(12);
  });

  it('mirrors real season score with max, never adds points', () => {
    const store = new SaveStore();
    store.commitRun(120, 0, '2026-12-16');
    expect(store.current.season.pts).toBe(120);
    store.commitRun(80, 0, '2026-12-16');
    expect(store.current.season.pts).toBe(120);
    store.mirrorSeasonScore(150, now);
    expect(store.current.season.pts).toBe(150);
    store.mirrorSeasonScore(100, now);
    expect(store.current.season.pts).toBe(150);
    // Server current-season score is parsed only when its season id matches.
    expect(parseServerSeasonScore({ seasonId: currentId, seasonScore: 400 }, currentId)).toEqual({ id: currentId, score: 400 });
    expect(parseServerSeasonScore({ season: { id: currentId, score: 500 } }, currentId)).toEqual({ id: currentId, score: 500 });
    expect(parseServerSeasonScore({ seasonId: currentId - 1, seasonScore: 999 }, currentId)).toBeNull();
    expect(parseServerSeasonScore({ seasonId: currentId, seasonScore: 999 }, currentId - 1)).toBeNull();
  });

  it('claim sums for 0, 50 and 1600 points; one save and a second claim pays 0', () => {
    const fresh = new SaveStore();
    expect(fresh.claimSeasonRewards(now)).toMatchObject({ ok: false, sparks: 0, tiers: [] });
    expect(fresh.current.sparks).toBe(0);

    const low = new SaveStore();
    low.mergeWrite({ season: { id: currentId, pts: 50, claimed: allUnclaimed, newSeen: true } });
    storage.saveWrites = 0;
    storage.backupWrites = 0;
    const fifty = low.claimSeasonRewards(now);
    expect(fifty).toEqual({ ok: true, sparks: 40, tiers: [0], reset: false });
    expect(storage.saveWrites).toBe(1);
    expect(storage.backupWrites).toBe(1);
    expect(low.current.sparks).toBe(40);
    expect(low.current.season.claimed).toEqual([true, false, false, false, false, false]);
    const secondFifty = low.claimSeasonRewards(now);
    expect(secondFifty).toEqual({ ok: false, sparks: 0, tiers: [], reset: false });
    expect(low.current.sparks).toBe(40);

    storage.clear();
    const high = new SaveStore();
    high.mergeWrite({ season: { id: currentId, pts: 1600, claimed: allUnclaimed, newSeen: true } });
    const all = high.claimSeasonRewards(now);
    expect(all).toEqual({ ok: true, sparks: 900, tiers: [0, 1, 2, 3, 4, 5], reset: false });
    expect(high.current.sparks).toBe(900);
    expect(high.current.season.claimed).toEqual([true, true, true, true, true, true]);
    const spare = high.current.sparks;
    const secondHigh = high.claimSeasonRewards(now);
    expect(secondHigh).toEqual({ ok: false, sparks: 0, tiers: [], reset: false });
    expect(high.current.sparks).toBe(spare);
    expect(high.current.season.claimed).toEqual([true, true, true, true, true, true]);
  });

  it('tier table matches the brief: 50=40, 150=60, 300=100, 600=150, 1000=220, 1600=330, total 900', () => {
    expect(SEASON_TIERS).toEqual([
      { points: 50, sparks: 40 },
      { points: 150, sparks: 60 },
      { points: 300, sparks: 100 },
      { points: 600, sparks: 150 },
      { points: 1000, sparks: 220 },
      { points: 1600, sparks: 330 },
    ]);
    expect(SEASON_TIERS.reduce((sum, t) => sum + t.sparks, 0)).toBe(900);
    expect(claimableSeasonRewards(0, allUnclaimed)).toEqual({ tiers: [], sparks: 0 });
    expect(claimableSeasonRewards(50, allUnclaimed)).toEqual({ tiers: [0], sparks: 40 });
    expect(claimableSeasonRewards(1600, allUnclaimed)).toEqual({ tiers: [0, 1, 2, 3, 4, 5], sparks: 900 });
    expect(freshSeason(now)).toEqual({ id: currentId, pts: 0, claimed: allUnclaimed, newSeen: false });
  });
});

describe('streak + season UI strings and 343 px fit contract', () => {
  const HTML = readFileSync(path.resolve('index.html'), 'utf8');
  const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
  const block = CSS.slice(CSS.indexOf('STREAK SAVE + SEASON TRACK'));

  it('home line, Daily Hub row, season row and panel have the required markup', () => {
    expect(HTML).toContain('id="menu-streak"');
    expect(HTML).toContain('id="daily-season-row"');
    expect(HTML).toContain('id="btn-season-track"');
    expect(HTML).toContain('Season track');
    expect(HTML).toContain('赛季进度');
    expect(HTML).toContain('id="daily-season-reset"');
    expect(HTML).toContain('id="screen-season"');
    expect(HTML).toContain('id="btn-season-claim"');
    expect(HTML).toContain('Claim rewards');
    expect(HTML).toContain('领取奖励');
    expect(HTML).toContain('Free track. No paid tier.');
    expect(HTML).toContain('免费进度，没有付费档位。');
    const seasonHtml = HTML.slice(HTML.indexOf('id="screen-season"'), HTML.indexOf('<!-- Skins shop -->'));
    expect(seasonHtml).not.toMatch(/countdown|timer|hours|paid pass|premium/i);
    const dailyHtml = HTML.slice(HTML.indexOf('id="screen-daily"'), HTML.indexOf('id="screen-season"'));
    expect(dailyHtml).not.toMatch(/countdown|timer|clock/i);
  });

  it('CSS sizes: home 13 px / max 319 px single line, 126 px bonus row, 72 px row, 56 px tiers, 180x44 claim, 120x36 / 136x40 button', () => {
    expect(block).toContain('.menu-streak');
    expect(block).toMatch(/\.menu-streak\s*\{[^}]*max-width:\s*319px;[^}]*font-size:\s*13px;/s);
    expect(block).toMatch(/\.menu-streak \.retention-line__en,[\s\S]*?white-space:\s*nowrap/);
    expect(block).toMatch(/\.daily-row--sparks\s*\{[^}]*min-height:\s*126px;/);
    expect(block).toContain('font-size: 13px;');
    expect(block).toMatch(/\.daily-row--has-save > \.daily-row__streak-save\s*\{[^}]*font-size:\s*13px;/s);
    expect(block).toMatch(/\.daily-season-row\s*\{[^}]*height:\s*72px;/s);
    expect(block).toMatch(/\.season-track-btn\s*\{[^}]*width:\s*120px;[^}]*height:\s*36px;/s);
    expect(block).toMatch(/@media \(min-width: 700px\)\s*\{\s*\.season-track-btn\s*\{[^}]*width:\s*136px;[^}]*height:\s*40px;/s);
    expect(block).toMatch(/\.season-tier\s*\{[^}]*height:\s*56px;/s);
    expect(block).toMatch(/\.season-claim-btn\s*\{[^}]*width:\s*180px;[^}]*height:\s*44px;/s);
    // Static gold bar for reached tiers, no pulse/keyframes/transition.
    expect(block).toContain('.season-tier.is-ready .season-tier__bar');
    expect(block).toContain('background: #ffd166;');
    expect(block).not.toContain('@keyframes');
    expect(block).not.toMatch(/\b(?:infinite|pulse|blink|shake)\b/i);
    expect(block).not.toContain('.btn--primary');
  });

  it('no countdown hours or second claim wording appears in the season panel strings', () => {
    expect(SEASON_TEXT.header).toEqual({ en: 'Season track', zh: '赛季进度' });
    expect(SEASON_TEXT.claim).toEqual({ en: 'Claim rewards', zh: '领取奖励' });
    expect(SEASON_TEXT.note).toEqual({ en: 'Free track. No paid tier.', zh: '免费进度，没有付费档位。' });
    expect(SEASON_TEXT.reset).toEqual({ en: 'New season. Track reset.', zh: '新赛季已开始，进度已重置。' });
    expect(JSON.stringify(SEASON_TEXT)).not.toMatch(/hour|countdown|timer|paid pass/i);
  });
});
