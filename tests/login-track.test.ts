import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../src/game/config';
import {
  LOGIN_TRACK_DAYS,
  LOGIN_TRACK_KEYS,
  LOGIN_TRACK_REWARDS,
  LOGIN_TRACK_TOTAL,
  claimLoginTrack,
  clearLoginTrack,
  emptyLoginTrack,
  isLoginDateKey,
  loginDateKey,
  loginTrackMigration,
  loginTrackView,
  migrateLoginTrackKeys,
  readLoginTrack,
  writeLoginTrack,
} from '../src/game/loginTrack';
import { SAVE_VERSION, SaveStore, defaultSave } from '../src/game/save';

class MemoryStorage {
  private readonly map = new Map<string, string>();
  log: string[] = [];
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
    this.log = [];
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.log.push(`remove:${key}`);
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.log.push(`set:${key}`);
    this.map.set(key, String(value));
  }
}

const storage = new MemoryStorage();
(globalThis as unknown as { window: unknown }).window = { localStorage: storage };

const storageKeys = () => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(Boolean) as string[];
const ndKeys = () => storageKeys().filter((key) => key.startsWith('nd.st.'));

beforeEach(() => {
  storage.clear();
});

describe('login track rewards and one-array tuning', () => {
  it('uses 50, 60, 70, 80, 90, 100, 150 for a 600 SPARKS week', () => {
    expect(LOGIN_TRACK_REWARDS).toEqual([50, 60, 70, 80, 90, 100, 150]);
    expect(LOGIN_TRACK_DAYS).toBe(7);
    expect(LOGIN_TRACK_TOTAL).toBe(600);
    expect(LOGIN_TRACK_TOTAL).toBeLessThan(630);
  });

  it('pays the exact sequence once per day and wraps to day 1 after day 7', () => {
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];
    const paid: number[] = [];
    for (const day of days) {
      const outcome = claimLoginTrack(day, (reward) => paid.push(reward), storage);
      expect(outcome.ok).toBe(true);
      expect(outcome.day).toBe(paid.length);
      expect(outcome.reward).toBe(LOGIN_TRACK_REWARDS[paid.length - 1]);
      expect(outcome.nextDay).toBe(paid.length === 7 ? 1 : paid.length + 1);
    }
    expect(paid).toEqual([50, 60, 70, 80, 90, 100, 150]);
    expect(paid.reduce((sum, value) => sum + value, 0)).toBe(600);
    expect(readLoginTrack(storage)).toEqual({ day: 1, lastClaim: '2026-12-07' });
    const doneView = loginTrackView(readLoginTrack(storage), '2026-12-07');
    expect(doneView.done).toBe(true);
    expect(doneView.status).toBe('claimed');
    expect(doneView.tiles.every((tile) => tile.state === 'done' && tile.check)).toBe(true);

    // Next local date starts day 1 again.
    const nextDay = claimLoginTrack('2026-12-08', (reward) => paid.push(reward), storage);
    expect(nextDay).toMatchObject({ ok: true, day: 1, reward: 50, nextDay: 2, date: '2026-12-08' });
    expect(readLoginTrack(storage)).toEqual({ day: 2, lastClaim: '2026-12-08' });
  });

  it('same-day second claim returns CLAIMED with 0 SPARKS and does not call addReward', () => {
    const addReward = vi.fn();
    const first = claimLoginTrack('2026-12-01', addReward, storage);
    expect(first).toMatchObject({ ok: true, day: 1, reward: 50, sparks: 50, nextDay: 2 });
    const second = claimLoginTrack('2026-12-01', addReward, storage);
    expect(second.ok).toBe(false);
    expect(second.status).toBe('claimed');
    expect(second.reason).toBe('claimed');
    expect(second.reward).toBe(0);
    expect(second.sparks).toBe(0);
    expect(second.day).toBe(0);
    expect(addReward).toHaveBeenCalledTimes(1);
    expect(readLoginTrack(storage)).toEqual({ day: 2, lastClaim: '2026-12-01' });
  });

  it('writes the date and next index BEFORE calling addReward', () => {
    let seen: { day: string | null; lastClaim: string | null } | null = null;
    const outcome = claimLoginTrack(
      '2026-12-01',
      () => {
        seen = { day: storage.getItem(LOGIN_TRACK_KEYS.day), lastClaim: storage.getItem(LOGIN_TRACK_KEYS.lastClaim) };
      },
      storage,
    );
    expect(outcome.ok).toBe(true);
    expect(seen).toEqual({ day: '2', lastClaim: '2026-12-01' });
  });

  it('does not pay when the guard cannot be stored', () => {
    const broken = {
      getItem: (key: string) => (key === LOGIN_TRACK_KEYS.day ? '1' : null),
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {},
    } as unknown as Storage;
    const addReward = vi.fn();
    const outcome = claimLoginTrack('2026-12-01', addReward, broken);
    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe('storage');
    expect(outcome.reward).toBe(0);
    expect(addReward).not.toHaveBeenCalled();
  });
});

describe('day rules and clock guard', () => {
  it('uses a local calendar date key, not UTC', () => {
    const local = new Date(2026, 11, 15, 0, 5, 0);
    expect(loginDateKey(local)).toBe('2026-12-15');
    expect(isLoginDateKey('2026-12-15')).toBe(true);
    expect(isLoginDateKey('2026-02-30')).toBe(false);
    expect(isLoginDateKey('2026-12-1')).toBe(false);
  });

  it('needs a new local date to claim again', () => {
    writeLoginTrack({ day: 2, lastClaim: '2026-12-01' }, storage);
    expect(loginTrackView(readLoginTrack(storage), '2026-12-01')).toMatchObject({ status: 'claimed', canClaim: false });
    expect(claimLoginTrack('2026-12-01', () => {}, storage).ok).toBe(false);
    expect(loginTrackView(readLoginTrack(storage), '2026-12-02')).toMatchObject({ status: 'ready', canClaim: true, activeDay: 2 });
    const paid = claimLoginTrack('2026-12-02', () => {}, storage);
    expect(paid).toMatchObject({ ok: true, day: 2, reward: 60 });
  });

  it('clock set back (last claim in the future) gives no claim and no countdown', () => {
    writeLoginTrack({ day: 3, lastClaim: '2026-12-10' }, storage);
    const view = loginTrackView(readLoginTrack(storage), '2026-12-05');
    expect(view.status).toBe('waiting');
    expect(view.clockBlocked).toBe(true);
    expect(view.canClaim).toBe(false);
    expect(view.activeDay).toBeNull();
    expect(view.tiles[0].state).toBe('done');
    expect(view.tiles[1].state).toBe('done');
    expect(view.tiles[2].state).toBe('future');
    const addReward = vi.fn();
    const outcome = claimLoginTrack('2026-12-05', addReward, storage);
    expect(outcome).toMatchObject({ ok: false, status: 'waiting', reason: 'clock', reward: 0, sparks: 0 });
    expect(addReward).not.toHaveBeenCalled();
    expect(readLoginTrack(storage)).toEqual({ day: 3, lastClaim: '2026-12-10' });
  });

  it('forward jump of many days pays one claim only, never back pay', () => {
    writeLoginTrack({ day: 2, lastClaim: '2026-11-01' }, storage);
    const addReward = vi.fn();
    const jump = claimLoginTrack('2026-12-01', addReward, storage);
    expect(jump).toMatchObject({ ok: true, day: 2, reward: 60, nextDay: 3 });
    expect(addReward).toHaveBeenCalledTimes(1);
    expect(addReward).toHaveBeenCalledWith(60);
    const again = claimLoginTrack('2026-12-01', addReward, storage);
    expect(again).toMatchObject({ ok: false, status: 'claimed', reward: 0 });
    expect(addReward).toHaveBeenCalledTimes(1);
    expect(readLoginTrack(storage)).toEqual({ day: 3, lastClaim: '2026-12-01' });
  });

  it('missed days never reset the track and never skip a day', () => {
    writeLoginTrack(emptyLoginTrack(), storage);
    expect(claimLoginTrack('2026-12-01', () => {}, storage)).toMatchObject({ day: 1, reward: 50, nextDay: 2 });
    // Miss four days: no claim on missed days, no reset, the next claim is day 2.
    const afterGap = claimLoginTrack('2026-12-06', () => {}, storage);
    expect(afterGap).toMatchObject({ ok: true, day: 2, reward: 60, nextDay: 3 });
    const nextDay = claimLoginTrack('2026-12-07', () => {}, storage);
    expect(nextDay).toMatchObject({ ok: true, day: 3, reward: 70, nextDay: 4 });
    const view = loginTrackView(readLoginTrack(storage), '2026-12-20');
    expect(view.day).toBe(4);
    expect(view.status).toBe('ready');
  });

  it('invalid or missing stored values fall back to day 1 safely', () => {
    storage.setItem(LOGIN_TRACK_KEYS.day, 'oops');
    storage.setItem(LOGIN_TRACK_KEYS.lastClaim, 'not-a-date');
    expect(readLoginTrack(storage)).toEqual({ day: 1, lastClaim: '' });
    storage.setItem(LOGIN_TRACK_KEYS.day, '99');
    expect(readLoginTrack(storage).day).toBe(7);
    storage.setItem(LOGIN_TRACK_KEYS.day, '-3');
    expect(readLoginTrack(storage).day).toBe(1);
  });

  it('exposes done, today and future tiles with no active day when claimed', () => {
    writeLoginTrack({ day: 4, lastClaim: '2026-12-03' }, storage);
    const ready = loginTrackView(readLoginTrack(storage), '2026-12-04');
    expect(ready.tiles.map((tile) => tile.state)).toEqual(['done', 'done', 'done', 'today', 'future', 'future', 'future']);
    expect(ready.tiles[3]).toMatchObject({ day: 4, reward: 80, check: false });
    expect(ready.activeDay).toBe(4);
    const claimed = loginTrackView(readLoginTrack(storage), '2026-12-03');
    expect(claimed.tiles.map((tile) => tile.state)).toEqual(['done', 'done', 'done', 'future', 'future', 'future', 'future']);
    expect(claimed.tiles[2]).toMatchObject({ day: 3, reward: 70, check: true });
    expect(claimed.activeDay).toBeNull();
  });
});

describe('migration from the old Daily Hub streak', () => {
  it('starts at day 1 when there is no old streak', () => {
    expect(loginTrackMigration(undefined, undefined, '2026-12-10')).toEqual({ day: 1, lastClaim: '' });
    expect(loginTrackMigration(0, '', '2026-12-10')).toEqual({ day: 1, lastClaim: '' });
  });

  it('clamps the old live streak day to 1..7', () => {
    expect(loginTrackMigration(4, '2026-12-09', '2026-12-10')).toEqual({ day: 5, lastClaim: '' });
    expect(loginTrackMigration(4, null, '2026-12-10')).toEqual({ day: 5, lastClaim: '' });
    expect(loginTrackMigration(9, '2026-12-09', '2026-12-10')).toEqual({ day: 7, lastClaim: '' });
  });

  it('keeps today claimed when the old bonus was claimed today and advances once', () => {
    expect(loginTrackMigration(3, '2026-12-10', '2026-12-10')).toEqual({ day: 4, lastClaim: '2026-12-10' });
    const migrated = loginTrackMigration(3, '2026-12-10', '2026-12-10');
    writeLoginTrack(migrated, storage);
    const view = loginTrackView(migrated, '2026-12-10');
    expect(view.status).toBe('claimed');
    expect(view.done).toBe(false);
    expect(view.tiles.slice(0, 3).every((tile) => tile.state === 'done')).toBe(true);
    const addReward = vi.fn();
    expect(claimLoginTrack('2026-12-10', addReward, storage).ok).toBe(false);
    expect(addReward).not.toHaveBeenCalled();
  });

  it('wraps after claiming old day 7 today, and pays only once on the next date', () => {
    const migrated = loginTrackMigration(7, '2026-12-10', '2026-12-10');
    expect(migrated).toEqual({ day: 1, lastClaim: '2026-12-10' });
    writeLoginTrack(migrated, storage);
    expect(loginTrackView(migrated, '2026-12-10')).toMatchObject({ status: 'claimed', done: true });
    expect(loginTrackView(migrated, '2026-12-11')).toMatchObject({ status: 'ready', activeDay: 1 });
    expect(claimLoginTrack('2026-12-11', () => {}, storage)).toMatchObject({ ok: true, day: 1, reward: 50 });
  });

  it('writes migration keys once and never overwrites existing track keys', () => {
    expect(migrateLoginTrackKeys(3, '2026-12-10', '2026-12-10', storage)).toBe(true);
    expect(readLoginTrack(storage)).toEqual({ day: 4, lastClaim: '2026-12-10' });
    expect(migrateLoginTrackKeys(7, '2026-12-11', '2026-12-11', storage)).toBe(false);
    expect(readLoginTrack(storage)).toEqual({ day: 4, lastClaim: '2026-12-10' });
  });

  it('fresh saves write no nd.st keys; old saves migrate and keep today claimed', () => {
    const today = loginDateKey();
    const fresh = new SaveStore();
    expect(fresh.current.v).toBe(3);
    expect(ndKeys()).toEqual([]);
    expect(SAVE_VERSION).toBe(3);

    const old = defaultSave();
    old.v = 2;
    old.sparks = 500;
    old.dailyHub.streak = 3;
    old.dailyHub.lastStreakDate = today;
    storage.setItem(STORAGE_KEYS.save, JSON.stringify(old));
    const migrated = new SaveStore();
    expect(migrated.current.v).toBe(3);
    expect(ndKeys().sort()).toEqual([LOGIN_TRACK_KEYS.day, LOGIN_TRACK_KEYS.lastClaim]);
    expect(readLoginTrack(storage)).toEqual({ day: 4, lastClaim: today });
    expect(migrated.current.sparks).toBe(500);
    // Already claimed today: claiming pays nothing twice.
    const outcome = migrated.claimLoginTrack(today, Date.now(), null);
    expect(outcome.ok).toBe(false);
    expect(outcome.reward).toBe(0);
    expect(outcome.balance).toBe(500);
    expect(migrated.current.sparks).toBe(500);
    // A reload keeps today's claimed state.
    const reloaded = new SaveStore();
    expect(readLoginTrack(storage)).toEqual({ day: 4, lastClaim: today });
    expect(reloaded.current.sparks).toBe(500);
    expect(reloaded.claimLoginTrack(today, Date.now(), null).ok).toBe(false);
  });
});

describe('SaveStore claim: keys, order, one pay per date, reload', () => {
  it('claim writes nd.st keys before the save write, pays once, and reload does not pay again', () => {
    const today = loginDateKey();
    const save = new SaveStore();
    const before = save.current.sparks;
    storage.log = [];
    const outcome = save.claimLoginTrack(today, Date.now(), null);
    expect(outcome).toMatchObject({ ok: true, day: 1, reward: 50, balance: before + 50, date: today, nextDay: 2 });
    expect(save.current.sparks).toBe(before + 50);
    expect(save.current.v).toBe(3);
    expect(outcome.newly).toEqual([]);
    const keysAfter = ndKeys().sort();
    expect(keysAfter).toEqual([LOGIN_TRACK_KEYS.day, LOGIN_TRACK_KEYS.lastClaim]);
    expect(new Set(keysAfter).size).toBe(2);
    expect(storage.getItem(LOGIN_TRACK_KEYS.day)).toBe('2');
    expect(storage.getItem(LOGIN_TRACK_KEYS.lastClaim)).toBe(today);
    // Claim guard writes precede the save slot write that carries the SPARKS change.
    const lastClaimAt = storage.log.indexOf(`set:${LOGIN_TRACK_KEYS.lastClaim}`);
    const dayAt = storage.log.indexOf(`set:${LOGIN_TRACK_KEYS.day}`);
    const saveAt = storage.log.findIndex((line) => line === `set:${STORAGE_KEYS.save}` || line.startsWith(`set:${STORAGE_KEYS.save}`));
    expect(lastClaimAt).toBeGreaterThanOrEqual(0);
    expect(dayAt).toBeGreaterThanOrEqual(0);
    expect(saveAt).toBeGreaterThan(lastClaimAt);
    expect(saveAt).toBeGreaterThan(dayAt);

    const callsBefore = storage.log.length;
    const second = save.claimLoginTrack(today, Date.now(), null);
    expect(second.ok).toBe(false);
    expect(second.status).toBe('claimed');
    expect(second.reward).toBe(0);
    expect(second.balance).toBe(before + 50);
    expect(save.current.sparks).toBe(before + 50);
    expect(storage.log.length).toBe(callsBefore);

    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBe(before + 50);
    expect(readLoginTrack(storage)).toEqual({ day: 2, lastClaim: today });
    const afterReload = reloaded.claimLoginTrack(today, Date.now(), null);
    expect(afterReload.ok).toBe(false);
    expect(afterReload.reward).toBe(0);
    expect(reloaded.current.sparks).toBe(before + 50);
  });

  it('two tabs claiming the same date pay once', () => {
    const today = loginDateKey();
    const a = new SaveStore();
    const b = new SaveStore();
    const before = a.current.sparks;
    const first = a.claimLoginTrack(today, Date.now(), null);
    const second = b.claimLoginTrack(today, Date.now(), null);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    expect(second.reward).toBe(0);
    const c = new SaveStore();
    expect(c.current.sparks).toBe(before + 50);
  });

  it('clearLoginTrack resets only the two keys', () => {
    writeLoginTrack({ day: 5, lastClaim: '2026-12-01' }, storage);
    storage.setItem('other.key', 'keep');
    clearLoginTrack(storage);
    expect(storage.getItem(LOGIN_TRACK_KEYS.day)).toBeNull();
    expect(storage.getItem(LOGIN_TRACK_KEYS.lastClaim)).toBeNull();
    expect(storage.getItem('other.key')).toBe('keep');
    expect(readLoginTrack(storage)).toEqual({ day: 1, lastClaim: '' });
  });
});
