import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_KEYS } from '../src/game/config';
import {
  DAILY_REWARD,
  addHubDays,
  dailyHubView,
  emptyDailyHub,
  mondayWeekKey,
  nextStreakDay,
  normalizeStoredStreak,
  rolloverDailyHub,
  sanitizeDailyHub,
  sparksForStreakDay,
  STREAK_BONUS_REWARD,
  STREAK_MAX_DAY,
  type DailyHubState,
} from '../src/game/daily';
import { defaultSave, SaveStore, type SaveState } from '../src/game/save';
import { formatString, t } from '../src/game/strings';

class MemoryStorage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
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
    this.map.set(key, String(value));
  }
}

const storage = new MemoryStorage();
(globalThis as unknown as { window: unknown }).window = { localStorage: storage };

const START = '2026-12-01';
const days = (count: number, start = START): string[] => Array.from({ length: count }, (_, i) => addHubDays(start, i));

beforeEach(() => {
  storage.clear();
});

function seededSave(hub: DailyHubState): void {
  const save = { ...defaultSave(), dailyHub: hub };
  storage.setItem(STORAGE_KEYS.save, JSON.stringify(save));
  storage.setItem(STORAGE_KEYS.saveBackup, JSON.stringify(save));
}

function runSavedSave(): SaveState | null {
  const raw = storage.getItem(STORAGE_KEYS.save);
  return raw ? (JSON.parse(raw) as SaveState) : null;
}

describe('day 1 to 7 stay unchanged', () => {
  it('keeps the exact original reward table and next-day progression', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((d) => sparksForStreakDay(d))).toEqual([10, 20, 30, 40, 50, 60, 80]);
    expect([1, 2, 3, 4, 5, 6, 7].map((d) => DAILY_REWARD[d === 7 ? 'sparksDay7plus' : (`sparksDay${d}` as 'sparksDay1')])).toEqual([
      10, 20, 30, 40, 50, 60, 80,
    ]);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((s) => nextStreakDay(s))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('pays days 1..7 through the existing SaveStore exactly once per day', () => {
    const store = new SaveStore();
    const paid: number[] = [];
    for (let i = 0; i < 7; i++) {
      const out = store.dailyClaim('sparks', days(7)[i], 1, 1000 + i);
      expect(out.ok).toBe(true);
      paid.push(out.sparks);
      expect(store.current.dailyHub.streak).toBe(i + 1);
    }
    expect(paid).toEqual([10, 20, 30, 40, 50, 60, 80]);
  });
});

describe('bonus loop days 8 to 14', () => {
  it('pays 20 SPARKS on day 8 and on every bonus day', () => {
    expect(STREAK_BONUS_REWARD).toBe(20);
    expect(DAILY_REWARD.sparksBonus).toBe(20);
    expect([8, 9, 10, 11, 12, 13, 14].map((d) => sparksForStreakDay(d))).toEqual(Array(7).fill(20));
    expect([7, 8, 9, 10, 11, 12, 13, 14].map((s) => nextStreakDay(s))).toEqual([8, 9, 10, 11, 12, 13, 14, 8]);

    const store = new SaveStore();
    const list = days(8);
    for (let i = 0; i < 7; i++) expect(store.dailyClaim('sparks', list[i], 1, 1000 + i).ok).toBe(true);
    const before = dailyHubView(store.current.dailyHub, list[7]);
    expect(before.sparks).toEqual({ claimed: false, streak: 7, day: 8, amount: 20 });
    const day8 = store.dailyClaim('sparks', list[7], 1, 2000);
    expect(day8).toMatchObject({ ok: true, sparks: 20, streak: 8 });
    expect(store.current.dailyHub.streak).toBe(8);
  });

  it('wraps after day 14 to day 8 and repeats the 8..14 loop with a 140 SPARKS cap per 7 bonus days', () => {
    expect(STREAK_MAX_DAY).toBe(14);
    expect(nextStreakDay(14)).toBe(8);
    expect([14, 15, 21, 22, 28, 30].map((d) => sparksForStreakDay(d))).toEqual([20, 20, 20, 20, 20, 20]);

    const store = new SaveStore();
    const list = days(28);
    const paid: number[] = [];
    const seen: number[] = [];
    for (let i = 0; i < list.length; i++) {
      const out = store.dailyClaim('sparks', list[i], 1, 1000 + i);
      expect(out.ok).toBe(true);
      paid.push(out.sparks);
      seen.push(store.current.dailyHub.streak);
    }
    expect(paid.slice(0, 7)).toEqual([10, 20, 30, 40, 50, 60, 80]);
    expect(paid.slice(7, 21)).toEqual(Array(14).fill(20));
    expect(seen.slice(0, 14)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(seen.slice(14, 21)).toEqual([8, 9, 10, 11, 12, 13, 14]);
    expect(seen.slice(21, 28)).toEqual([8, 9, 10, 11, 12, 13, 14]);
    // Each block of 7 bonus days pays exactly 140 SPARKS.
    expect(paid.slice(7, 14).reduce((a, b) => a + b, 0)).toBe(140);
    expect(paid.slice(14, 21).reduce((a, b) => a + b, 0)).toBe(140);
    expect(paid.slice(21, 28).reduce((a, b) => a + b, 0)).toBe(140);
  });
});

describe('missed day, pay-once, clock guard and old saves', () => {
  it('a missed day still resets the streak to day 1 and keeps every claimed reward', () => {
    const store = new SaveStore();
    const list = days(16);
    for (let i = 0; i < 15; i++) expect(store.dailyClaim('sparks', list[i], 1, 1000 + i).ok).toBe(true);
    const balanceBefore = store.current.sparks;
    const claimsBefore = JSON.parse(JSON.stringify(store.current.dailyHub.claims));
    expect(store.current.dailyHub.streak).toBe(8);
    expect(claimsBefore).toHaveLength(15);

    // Skip days 15, 16 and 17: gap 4 resets the streak without consuming the save.
    const missed = addHubDays(list[14], 4);
    const rolled = store.dailyRollover(missed, 9000, mondayWeekKey(missed));
    expect(rolled).toEqual({ changed: true, reset: true, graceApplied: false });
    expect(store.current.dailyHub.streak).toBe(0);
    expect(store.current.sparks).toBe(balanceBefore);
    expect(store.current.dailyHub.claims).toEqual(claimsBefore);
    expect(dailyHubView(store.current.dailyHub, missed).sparks).toEqual({ claimed: false, streak: 0, day: 1, amount: 10 });

    const back = store.dailyClaim('sparks', missed, 1, 9001);
    expect(back).toMatchObject({ ok: true, sparks: 10, streak: 1 });
    expect(store.current.dailyHub.streak).toBe(1);
    expect(store.current.dailyHub.claims).toHaveLength(16);
    // All previous claim dates are still in the save.
    for (const claim of claimsBefore) expect(store.current.dailyHub.claims).toContainEqual(claim);
  });

  it('double tap pays once per day and a reload keeps the bonus day state', () => {
    const store = new SaveStore();
    const list = days(8);
    for (let i = 0; i < 7; i++) expect(store.dailyClaim('sparks', list[i], 1, 1000 + i).ok).toBe(true);
    const before = store.current.sparks;
    const first = store.dailyClaim('sparks', list[7], 1, 2000);
    expect(first).toMatchObject({ ok: true, sparks: 20, streak: 8 });
    const balance = store.current.sparks;
    const second = store.dailyClaim('sparks', list[7], 2, 2001);
    expect(second).toMatchObject({ ok: false, reason: 'already', sparks: 0 });
    expect(store.current.sparks).toBe(balance);
    expect(store.current.sparks).toBe(before + 20);
    expect(store.current.dailyHub.streak).toBe(8);
    expect(store.current.dailyHub.claims.filter((c) => c.id === 'sparks' && c.date === list[7])).toHaveLength(1);

    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBe(balance);
    expect(reloaded.current.dailyHub.streak).toBe(8);
    expect(reloaded.current.dailyHub.lastStreakDate).toBe(list[7]);
    expect(dailyHubView(reloaded.current.dailyHub, list[7]).sparks).toEqual({
      claimed: true,
      streak: 8,
      day: 8,
      amount: 20,
    });
    expect(reloaded.dailyClaim('sparks', list[7], 3, 3000)).toMatchObject({ ok: false, reason: 'already', sparks: 0 });
  });

  it('uses the existing streak clock guard when the date moves backwards', () => {
    const store = new SaveStore();
    const list = days(8);
    for (let i = 0; i < 7; i++) expect(store.dailyClaim('sparks', list[i], 1, 1000 + i).ok).toBe(true);
    // Clock set back before the last claim date (to an unclaimed date): rollover
    // does nothing, and a backward claim attempt pays nothing and keeps state.
    const future = list[6];
    const past = addHubDays(future, -10);
    const hubBefore = JSON.parse(JSON.stringify(store.current.dailyHub)) as DailyHubState;
    const sparksBefore = store.current.sparks;
    expect(rolloverDailyHub(store.current.dailyHub, past, mondayWeekKey(past))).toEqual({
      changed: false,
      reset: false,
      graceApplied: false,
    });
    const back = store.dailyClaim('sparks', past, 1, 2000);
    expect(back).toMatchObject({ ok: false, reason: 'not_ready', sparks: 0 });
    expect(store.current.sparks).toBe(sparksBefore);
    expect(store.current.dailyHub.streak).toBe(hubBefore.streak);
    expect(store.current.dailyHub.lastStreakDate).toBe(future);
    expect(store.current.dailyHub.claims).toEqual(hubBefore.claims);
  });

  it('old save with day 7 finished continues on bonus day 8', () => {
    const list = days(7);
    const oldHub: DailyHubState = {
      ...emptyDailyHub(),
      claims: list.map((date, i) => ({ id: 'sparks', date, at: 1000 + i })),
      streak: 7,
      lastStreakDate: list[6],
      date: list[6],
    };
    seededSave(oldHub);
    const store = new SaveStore();
    const day8 = addHubDays(list[6], 1);
    expect(store.current.dailyHub.streak).toBe(7);
    const rolled = store.dailyRollover(day8, 3000, mondayWeekKey(day8));
    expect(rolled).toEqual({ changed: true, reset: false, graceApplied: false });
    expect(store.current.dailyHub.streak).toBe(7);
    expect(dailyHubView(store.current.dailyHub, day8).sparks).toEqual({ claimed: false, streak: 7, day: 8, amount: 20 });
    const out = store.dailyClaim('sparks', day8, 1, 3001);
    expect(out).toMatchObject({ ok: true, sparks: 20, streak: 8 });
    expect(store.current.dailyHub.streak).toBe(8);
    expect(store.current.dailyHub.claims).toHaveLength(8);
  });

  it('old save with a broken streak resets to day 1 and keeps its claims and balance', () => {
    const oldHub: DailyHubState = {
      ...emptyDailyHub(),
      claims: [{ id: 'sparks', date: '2026-11-20', at: 100 }],
      streak: 6,
      lastStreakDate: '2026-11-20',
      date: '2026-11-20',
    };
    seededSave(oldHub);
    const store = new SaveStore();
    const balanceBefore = store.current.sparks;
    const today = '2026-12-01';
    const rolled = store.dailyRollover(today, 3000, mondayWeekKey(today));
    expect(rolled).toEqual({ changed: true, reset: true, graceApplied: false });
    expect(store.current.dailyHub.streak).toBe(0);
    expect(store.current.sparks).toBe(balanceBefore);
    expect(dailyHubView(store.current.dailyHub, today).sparks).toEqual({ claimed: false, streak: 0, day: 1, amount: 10 });
    const out = store.dailyClaim('sparks', today, 1, 3001);
    expect(out).toMatchObject({ ok: true, sparks: 10, streak: 1 });
    expect(store.current.dailyHub.claims.some((c) => c.id === 'sparks' && c.date === '2026-11-20')).toBe(true);
  });

  it('missing or out-of-range stored day values default to day 1', () => {
    expect(normalizeStoredStreak(undefined)).toBe(0);
    expect(normalizeStoredStreak(null)).toBe(0);
    expect(normalizeStoredStreak('abc')).toBe(0);
    expect(normalizeStoredStreak(-1)).toBe(0);
    expect(normalizeStoredStreak(15)).toBe(0);
    expect(normalizeStoredStreak(99)).toBe(0);
    expect(normalizeStoredStreak(14)).toBe(14);
    expect(normalizeStoredStreak('8')).toBe(8);

    const yesterday = '2026-11-30';
    for (const streak of [undefined, -4, 15, 99, 'nope']) {
      const raw = {
        ...emptyDailyHub(),
        streak,
        lastStreakDate: yesterday,
        date: yesterday,
        claims: [{ id: 'sparks', date: '2026-11-29', at: 50 }],
      };
      const clean = sanitizeDailyHub(raw);
      expect(clean.streak).toBe(0);
      expect(clean.lastStreakDate).toBe(yesterday);
      expect(clean.claims).toHaveLength(1);
      const today = '2026-12-01';
      expect(dailyHubView(clean, today).sparks).toEqual({ claimed: false, streak: 0, day: 1, amount: 10 });
      seededSave(raw as unknown as DailyHubState);
      const store = new SaveStore();
      expect(store.current.dailyHub.streak).toBe(0);
      expect(store.dailyClaim('sparks', today, 1, 4000)).toMatchObject({ ok: true, sparks: 10, streak: 1 });
    }
    // Pure view also treats an unsanitized out-of-range day as day 1.
    const dirty = { ...emptyDailyHub(), streak: 15, lastStreakDate: yesterday, date: yesterday };
    expect(dailyHubView(dirty, '2026-12-01').sparks).toEqual({ claimed: false, streak: 0, day: 1, amount: 10 });
    expect(runSavedSave()).not.toBeNull();
  });
});

describe('EN and zh copy', () => {
  it('matches the exact daily rewards copy pairs', () => {
    expect(t('daily.rewards', 'en')).toBe('Daily rewards');
    expect(t('daily.rewards', 'zh')).toBe('每日奖励');
    expect(formatString(t('daily.claimSparks', 'en'), { n: 20 })).toBe('Claim 20 SPARKS');
    expect(formatString(t('daily.claimSparks', 'zh'), { n: 20 })).toBe('领取 20 火花');
    expect(t('daily.claimed', 'en')).toBe('Claimed');
    expect(t('daily.claimed', 'zh')).toBe('已领取');
    expect(t('daily.todayClaimed', 'en')).toBe("Today's reward is claimed.");
    expect(t('daily.todayClaimed', 'zh')).toBe('今日奖励已领取。');
  });
});
