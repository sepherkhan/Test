import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { applyCheatCode } from '../src/cheats';
import { STORAGE_KEYS } from '../src/game/config';
import { emptyDailyHub, mondayWeekKey, mondayWeekKeyAt, type DailyHubState } from '../src/game/daily';
import { LOGIN_TRACK_KEYS, loginDateKey, readLoginTrack } from '../src/game/loginTrack';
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

function yesterdayKey(): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

beforeEach(() => {
  storage.clear();
});

describe('week key helpers (kept for daily hub rollover)', () => {
  it('rolls the Monday week key across a year boundary', () => {
    expect(mondayWeekKey('2027-01-01')).toBe('2026-12-28');
    expect(mondayWeekKey('2027-01-03')).toBe('2026-12-28');
    expect(mondayWeekKey('2027-01-04')).toBe('2027-01-04');
    expect(mondayWeekKeyAt(new Date(2027, 0, 3, 12, 0, 0).getTime())).toBe('2026-12-28');
    expect(mondayWeekKeyAt(new Date(2027, 0, 4, 12, 0, 0).getTime())).toBe('2027-01-04');
  });
});

describe('old daily streak migration and cheats', () => {
  it('old save missing saveWeek/season migrates with 0 SPARKS paid, untouched progress, login keys written once and idempotent', () => {
    const yesterday = yesterdayKey();
    const base = defaultSave() as unknown as Record<string, unknown>;
    const oldHub = {
      claims: [{ id: 'sparks', date: '2026-12-10', at: 100 }],
      streak: 4,
      lastStreakDate: yesterday,
      activity: { level: yesterday, crate: '', quick: '' },
    };
    const old = { ...base, best: 8800, sparks: 640, dailyHub: oldHub };
    delete old.season;
    delete old.dailyHub;
    storage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...old, dailyHub: oldHub }));
    // Force the pre-login-track save shape: v2 with no saveWeek/season.
    storage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...old, dailyHub: oldHub, v: 2 }));

    const first = new SaveStore();
    expect(first.current.sparks).toBe(640);
    expect(first.current.best).toBe(8800);
    expect(first.current.dailyHub.streak).toBe(4);
    // Retired SPARKS claims are dropped; the old streak data remains readable for migration.
    expect(first.current.dailyHub.claims).toHaveLength(0);
    expect(first.current.dailyHub.saveWeek).toBe('');
    expect(first.current.dailyHub.graceUsed).toBe(false);
    expect(first.current.season).toEqual(emptySeasonState());
    expect(readLoginTrack()).toEqual({ day: 5, lastClaim: '' });
    expect(storage.getItem(LOGIN_TRACK_KEYS.day)).toBe('5');
    expect(storage.getItem(LOGIN_TRACK_KEYS.lastClaim)).toBeNull();
    const once = storage.getItem(STORAGE_KEYS.save);

    const second = new SaveStore();
    expect(second.current.sparks).toBe(640);
    expect(second.current.dailyHub.streak).toBe(4);
    expect(second.current.dailyHub.saveWeek).toBe('');
    expect(second.current.season).toEqual(first.current.season);
    expect(readLoginTrack()).toEqual({ day: 5, lastClaim: '' });
    expect(storage.getItem(STORAGE_KEYS.save)).toBe(once);
  });

  it('old save claimed today keeps today claimed in the login track with 0 SPARKS paid', () => {
    const today = loginDateKey();
    const old = defaultSave();
    old.v = 2;
    old.sparks = 640;
    old.dailyHub.streak = 3;
    old.dailyHub.lastStreakDate = today;
    old.dailyHub.claims = [{ id: 'sparks', date: today, at: 100 }];
    storage.setItem(STORAGE_KEYS.save, JSON.stringify(old));
    const store = new SaveStore();
    expect(store.current.sparks).toBe(640);
    expect(readLoginTrack()).toEqual({ day: 4, lastClaim: today });
    expect(store.claimLoginTrack(today, 999).ok).toBe(false);
    expect(store.current.sparks).toBe(640);
    expect(stored().sparks).toBe(640);
  });

  it('DEV SPARKS cheat leaves login track, daily hub fields and season alone', () => {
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
    expect(readLoginTrack()).toEqual({ day: 4, lastClaim: '' });
    expect(storage.getItem(LOGIN_TRACK_KEYS.day)).toBe('4');
  });
});

describe('old streak UI removed; quest streak row and login track stay', () => {
  const HTML = readFileSync(path.resolve('index.html'), 'utf8');
  const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
  const DAILY_SRC = readFileSync(path.resolve('src/ui/daily.ts'), 'utf8');
  const LOGIN_SRC = readFileSync(path.resolve('src/game/loginTrack.ts'), 'utf8');

  it('keeps the calm Home login card and removes the old home streak line and 126 px SPARKS row', () => {
    expect(HTML).toContain('id="menu-login-track"');
    expect(HTML).not.toContain('id="menu-streak"');
    expect(HTML).not.toContain('id="daily-season-row"');
    expect(HTML).not.toContain('id="btn-season-track"');
    expect(CSS).not.toContain('.menu-streak');
    expect(CSS).not.toContain('.daily-row--sparks');
    expect(CSS).not.toContain('.daily-row--has-save');
    expect(CSS).not.toContain('.daily-row__streak-save');
    expect(CSS).toContain('.home-login-card');
    expect(LOGIN_SRC).not.toContain('resets in');
    expect(LOGIN_SRC).not.toContain('countdown');
  });

  it('removes old streak helpers and SPARKS row from the hub while keeping the daily quest streak row', () => {
    expect(DAILY_SRC).not.toContain('homeStreakLine');
    expect(DAILY_SRC).not.toContain('streakSaveLine');
    expect(DAILY_SRC).not.toContain('sparksForStreakDay');
    expect(DAILY_SRC).not.toContain("id: 'sparks'");
    expect(DAILY_SRC).toContain("row.id = 'daily-quest-streak'");
    expect(DAILY_SRC).toContain('loginTrackCardElement');
    expect(CSS).toContain('.dq-streak');
  });
});
