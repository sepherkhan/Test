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
import { emptySeasonState } from '../src/game/season';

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

  it('a day 8 bonus claim continues past day 7, clears graceUsed and leaves saveWeek unchanged', () => {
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
    expect(out.streak).toBe(8);
    expect(out.sparks).toBe(20);
    expect(store.current.dailyHub.streak).toBe(8);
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
      en: 'Day 7 streak. Next: +20 SPARKS.',
      zh: '连胜第 7 天，下次 +20 火花。',
    });
    expect(homeStreakLine(10)).toEqual({
      en: 'Day 10 streak. Next: +20 SPARKS.',
      zh: '连胜第 10 天，下次 +20 火花。',
    });
    expect(homeStreakLine(14)).toEqual({
      en: 'Day 14 streak. Next: +20 SPARKS.',
      zh: '连胜第 14 天，下次 +20 火花。',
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
    expect(first.current.season).toEqual(emptySeasonState());
    const once = storage.getItem(STORAGE_KEYS.save);

    const second = new SaveStore();
    expect(second.current.sparks).toBe(640);
    expect(second.current.dailyHub.streak).toBe(4);
    expect(second.current.dailyHub.saveWeek).toBe('');
    expect(second.current.season).toEqual(first.current.season);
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
    expect(reloaded.current.season.points).toBe(0);
  });
});

describe('streak UI strings and 343 px fit contract', () => {
  const HTML = readFileSync(path.resolve('index.html'), 'utf8');
  const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
  const block = CSS.slice(CSS.indexOf('STREAK SAVE + SEASON TRACK'), CSS.indexOf('SEASON TRACK (calm'));

  it('keeps the home streak line and the 126 px SPARKS row with streak save line', () => {
    expect(HTML).toContain('id="menu-streak"');
    expect(HTML).not.toContain('id="daily-season-row"');
    expect(HTML).not.toContain('id="btn-season-track"');
    expect(block).toContain('.menu-streak');
    expect(block).toMatch(/\.menu-streak\s*\{[^}]*max-width:\s*319px;[^}]*font-size:\s*13px;/s);
    expect(block).toMatch(/\.menu-streak \.retention-line__en,[\s\S]*?white-space:\s*nowrap/);
    expect(block).toMatch(/\.daily-row--sparks\s*\{[^}]*min-height:\s*126px;/);
    expect(block).toContain('font-size: 13px;');
    expect(block).toMatch(/\.daily-row--has-save > \.daily-row__streak-save\s*\{[^}]*font-size:\s*13px;/s);
    expect(block).not.toContain('@keyframes');
  });
});
