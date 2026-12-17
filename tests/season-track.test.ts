import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SEASON_DAY_MS,
  SEASON_EPOCH_MS,
  SEASON_LENGTH_DAYS,
  SEASON_LENGTH_MS,
  SEASON_MAX_POINTS,
  SEASON_MAX_SPARKS,
  SEASON_TIER_POINTS,
  SEASON_TIER_SPARKS,
  SEASON_TIERS,
  SEASON_UTC8_OFFSET_MS,
  addSeasonPoints,
  emptySeasonState,
  mergeSeason,
  openSeasonState,
  sameSeason,
  sanitizeSeason,
  seasonInfo,
  seasonInfoForId,
  seasonPercent,
  seasonView,
  unclaimedReachedSparks,
  unclaimedReachedTiers,
} from '../src/game/season';
import { STORAGE_KEYS } from '../src/game/config';
import { defaultSave, mergeSaves, SaveStore, sanitizeSave, type SaveState } from '../src/game/save';
import { SeasonUI, type SeasonClaimOutcome } from '../src/ui/season';

const START = Date.parse('2026-01-05T00:00:00+08:00');
const NOW = Date.parse('2026-12-16T12:00:00+08:00');
const CURRENT_ID = seasonInfo(NOW).id;
const TODAY = '2026-12-16';
const ONE_DAY = 86_400_000;
const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');

function storedNow(): SaveState {
  const raw = window.localStorage.getItem(STORAGE_KEYS.save);
  return sanitizeSave(raw ? JSON.parse(raw) : null);
}

function seedSave(overrides: Partial<SaveState>): void {
  window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...defaultSave(), ...overrides }));
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('fixed season values and math (UTC+8, 28 days, exclusive end)', () => {
  it('keeps every fixed number exact', () => {
    expect(SEASON_LENGTH_DAYS).toBe(28);
    expect(SEASON_LENGTH_MS).toBe(28 * 86_400_000);
    expect(SEASON_DAY_MS).toBe(86_400_000);
    expect(SEASON_UTC8_OFFSET_MS).toBe(8 * 60 * 60 * 1000);
    expect(SEASON_EPOCH_MS).toBe(START);
    expect(SEASON_EPOCH_MS).toBe(1_767_542_400_000);
    expect(SEASON_TIER_POINTS).toEqual([50, 150, 300, 600, 1000, 1600]);
    expect(SEASON_TIER_SPARKS).toEqual([40, 60, 100, 150, 220, 330]);
    expect(SEASON_TIERS.map((t) => `${t.points}->${t.sparks}`)).toEqual([
      '50->40',
      '150->60',
      '300->100',
      '600->150',
      '1000->220',
      '1600->330',
    ]);
    expect(SEASON_TIER_SPARKS.reduce((a, b) => a + b, 0)).toBe(900);
    expect(SEASON_MAX_POINTS).toBe(1600);
    expect(SEASON_MAX_SPARKS).toBe(900);
  });

  it('maps the first day to Season 1 Day 1 with the real UTC+8 end date and 28 days left', () => {
    const info = seasonInfo(START);
    expect(info).toMatchObject({
      id: 1,
      index: 0,
      day: 1,
      dayIndex: 0,
      daysLeft: 28,
      startDate: '2026-01-05',
      endDate: '2026-02-02',
      lastDate: '2026-02-01',
    });
    expect(info.startMs).toBe(START);
    expect(info.endMs).toBe(START + 28 * ONE_DAY);
    // 00:00 UTC+8 is 16:00 UTC the day before.
    expect(new Date(info.endMs).toISOString()).toBe('2026-02-01T16:00:00.000Z');
  });

  it('maps the last day to Day 28 with 1 day left and keeps the end exclusive', () => {
    const last = seasonInfo(START + SEASON_LENGTH_MS - 1);
    expect(last).toMatchObject({ id: 1, day: 28, dayIndex: 27, daysLeft: 1, endDate: '2026-02-02', lastDate: '2026-02-01' });
    // UTC-8 boundary: 2026-02-01 23:59:59.999 UTC+8 is still Season 1.
    const utcBefore = Date.parse('2026-02-01T15:59:59.999Z');
    expect(seasonInfo(utcBefore).id).toBe(1);
    expect(seasonInfo(utcBefore).day).toBe(28);
  });

  it('rolls over exactly at the exclusive end and on the true UTC+8 midnight', () => {
    const atEnd = seasonInfo(START + SEASON_LENGTH_MS);
    expect(atEnd).toMatchObject({
      id: 2,
      index: 1,
      day: 1,
      dayIndex: 0,
      daysLeft: 28,
      startDate: '2026-02-02',
      endDate: '2026-03-02',
      lastDate: '2026-03-01',
    });
    expect(atEnd.startMs).toBe(START + SEASON_LENGTH_MS);
    const utcEnd = Date.parse('2026-02-01T16:00:00.000Z');
    expect(seasonInfo(utcEnd - 1).id).toBe(1);
    expect(seasonInfo(utcEnd).id).toBe(2);
    // Later rollovers repeat every 28 days.
    const season13 = seasonInfo(NOW);
    expect(season13.id).toBe(13);
    expect(season13.endMs).toBe(START + 12 * SEASON_LENGTH_MS + SEASON_LENGTH_MS);
    expect(season13.endDate).toBe('2027-01-04');
    expect(season13.day).toBe(Math.floor((NOW - yearStart(13)) / ONE_DAY) + 1);
    expect(season13.daysLeft).toBeGreaterThanOrEqual(1);
    expect(season13.daysLeft).toBeLessThanOrEqual(28);
  });

  it('handles a wrong device clock without negative seasons, bad days or hidden days left', () => {
    const past = seasonInfo(Date.parse('2020-01-01T12:00:00+08:00'));
    expect(past).toMatchObject({
      id: 1,
      index: 0,
      day: 1,
      dayIndex: 0,
      daysLeft: 28,
      startDate: '2026-01-05',
      endDate: '2026-02-02',
    });
    const farFuture = seasonInfo(Date.parse('2099-12-31T23:00:00+08:00'));
    expect(Number.isFinite(farFuture.id)).toBe(true);
    expect(farFuture.id).toBeGreaterThan(900);
    expect(farFuture.day).toBeGreaterThanOrEqual(1);
    expect(farFuture.day).toBeLessThanOrEqual(28);
    expect(farFuture.daysLeft).toBeGreaterThanOrEqual(1);
    expect(farFuture.daysLeft).toBeLessThanOrEqual(28);
    expect(farFuture.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // A stored newer season renders safely when the clock is behind its start.
    const behind = seasonInfoForId(2, Date.parse('2020-01-01T00:00:00Z'));
    expect(behind).toMatchObject({ id: 2, day: 1, daysLeft: 28, startDate: '2026-02-02' });
    // Garbage input must not throw or produce NaN.
    const fallback = seasonInfo(Number.NaN);
    expect(Number.isFinite(fallback.id)).toBe(true);
    expect(fallback.daysLeft).toBeGreaterThanOrEqual(1);
  });

  it('maps points to the bar percentage and clamped bounds', () => {
    expect(seasonPercent(0)).toBe(0);
    expect(seasonPercent(800)).toBe(50);
    expect(seasonPercent(1600)).toBe(100);
    expect(seasonPercent(99999)).toBe(100);
    expect(seasonPercent(-20)).toBe(0);
  });
});

function yearStart(id: number): number {
  return START + (id - 1) * SEASON_LENGTH_MS;
}

describe('bar, six tiers and true next-tier line', () => {
  it('starts at 0 points with 50 points needed for the first tier', () => {
    const view = seasonView({ ...emptySeasonState(CURRENT_ID) }, NOW);
    expect(view).toMatchObject({ points: 0, best: 0, percent: 0, next: { points: 50, sparks: 40, remaining: 50 }, rollover: null });
    expect(view.tiers).toHaveLength(6);
    expect(view.tiers.every((t) => !t.reached && !t.claimed && !t.claimable)).toBe(true);
  });

  it('builds the next tier only from real stored points and claimed[]', () => {
    const state = { id: CURRENT_ID, points: 620, best: 420, claimed: [50, 150], rollover: null };
    const view = seasonView(state, NOW);
    expect(view.percent).toBeCloseTo((620 / 1600) * 100, 8);
    expect(view.next).toEqual({ points: 1000, sparks: 220, remaining: 380 });
    expect(view.tiers.map((t) => [t.points, t.reached, t.claimed, t.claimable])).toEqual([
      [50, true, true, false],
      [150, true, true, false],
      [300, true, false, true],
      [600, true, false, true],
      [1000, false, false, false],
      [1600, false, false, false],
    ]);
  });

  it('shows no next tier and a 100% bar after all six tiers are reached', () => {
    const view = seasonView({ id: CURRENT_ID, points: 1700, best: 900, claimed: [], rollover: null }, NOW);
    expect(view.percent).toBe(100);
    expect(view.next).toBeNull();
    expect(view.tiers.every((t) => t.reached)).toBe(true);
    // Exactly 1600 still has no next tier.
    expect(seasonView({ id: CURRENT_ID, points: 1600, best: 1600, claimed: [], rollover: null }, NOW).next).toBeNull();
  });

  it('treats reached tiers as claimable only until claimed[] marks them', () => {
    const state = { id: CURRENT_ID, points: 150, best: 150, claimed: [50], rollover: null };
    const view = seasonView(state, NOW);
    expect(view.tiers[0]).toMatchObject({ reached: true, claimed: true, claimable: false });
    expect(view.tiers[1]).toMatchObject({ reached: true, claimed: false, claimable: true });
    expect(view.next).toEqual({ points: 300, sparks: 100, remaining: 150 });
  });
});

describe('claim rows, claimed[] guard and SPARKS saved once', () => {
  it('starts a new save in the current season with 0 points and no rollover payout', () => {
    const store = new SaveStore();
    expect(store.current.season).toEqual(emptySeasonState());
    const out = store.openSeason(NOW);
    expect(out).toMatchObject({ initialized: true, rolled: false, paid: 0, paidSeason: 0, changed: true });
    expect(store.current.season).toEqual(emptySeasonState(CURRENT_ID));
    expect(store.current.sparks).toBe(0);
    const again = new SaveStore().openSeason(NOW);
    expect(again).toMatchObject({ initialized: false, rolled: false, paid: 0, changed: false });
  });

  it('migrates an old save with no season data without losing any old field', () => {
    const old = defaultSave();
    delete (old as Partial<SaveState>).season;
    const raw = {
      ...old,
      best: 8800,
      sparks: 640,
      sparksAt: 50,
      owned: ['ship-starhopper', 'animal-tabby-cat'],
      skin: 'animal-tabby-cat',
      daily: ['2026-12-13', '2026-12-14'],
      stats: { ...old.stats, runs: 12, sparksEarned: 10220 },
      updatedAt: 50,
    };
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(raw));
    const store = new SaveStore();
    expect(store.current.best).toBe(8800);
    expect(store.current.sparks).toBe(640);
    expect(store.current.owned.slice().sort()).toEqual(['animal-tabby-cat', 'ship-starhopper']);
    expect(store.current.daily).toEqual(['2026-12-13', '2026-12-14']);
    expect(store.current.season).toEqual(emptySeasonState());
    const out = store.openSeason(NOW);
    expect(out).toMatchObject({ initialized: true, rolled: false, paid: 0 });
    expect(store.current.season).toEqual(emptySeasonState(CURRENT_ID));
    expect(store.current.sparks).toBe(640);
    expect(store.current.best).toBe(8800);
  });

  it('adds season points from real play only and tracks the best single play', () => {
    const store = new SaveStore();
    store.openSeason(NOW);
    store.earnSparks(500);
    expect(store.current.season.points).toBe(0);
    store.spendSparks(100);
    expect(store.current.season.points).toBe(0);

    store.addSeasonPlay(120, NOW);
    store.addSeasonPlay(80, NOW);
    expect(store.current.season).toMatchObject({ id: CURRENT_ID, points: 200, best: 120, claimed: [] });
    store.addSeasonPlay(-50, NOW);
    store.addSeasonPlay(Number.NaN, NOW);
    expect(store.current.season.points).toBe(200);
  });

  it('adds real run score once in commitRun and only the extra score after a revive', () => {
    const store = new SaveStore();
    store.openSeason(NOW);
    const first = store.commitRun(200, 0, TODAY, NOW);
    expect(store.current.season).toMatchObject({ points: 200, best: 200 });
    const revived = store.commitRevivedRun(first, 350, 0, TODAY, NOW);
    expect(revived.score).toBe(350);
    expect(store.current.season).toMatchObject({ points: 350, best: 350 });
    // Same score on another revive adds nothing.
    store.commitRevivedRun(revived, 350, 0, TODAY, NOW);
    expect(store.current.season.points).toBe(350);
  });

  it('adds campaign and match scores through noteRun and noteMatch', () => {
    const store = new SaveStore();
    store.openSeason(NOW);
    store.noteRun(TODAY, 420, NOW);
    store.noteMatch(true, TODAY, 80, NOW);
    expect(store.current.season).toMatchObject({ points: 500, best: 420 });
  });

  it('claims reached tiers one tap each, several in one visit and never twice', () => {
    const store = new SaveStore();
    store.openSeason(NOW);
    store.addSeasonPlay(320, NOW);
    const start = store.current.sparks;

    const a = store.claimSeasonTier(50, NOW);
    expect(a).toMatchObject({ ok: true, tier: 50, sparks: 40, balance: start + 40, rolloverPaid: 0 });
    expect(store.current.season.claimed).toEqual([50]);
    expect(store.current.sparks).toBe(start + 40);
    expect(store.current.stats.sparksEarned).toBe(40);

    // Second tap on the same tier: 0 paid, claimed[] stays unique.
    const again = store.claimSeasonTier(50, NOW);
    expect(again).toMatchObject({ ok: false, reason: 'already', sparks: 0, balance: start + 40 });
    expect(store.current.season.claimed).toEqual([50]);
    expect(store.current.sparks).toBe(start + 40);

    // Reload after the claim: claimed[] guard survives, next tier can still be claimed.
    const reloaded = new SaveStore();
    expect(reloaded.current.season.claimed).toEqual([50]);
    expect(reloaded.current.sparks).toBe(start + 40);
    expect(reloaded.claimSeasonTier(50, NOW)).toMatchObject({ ok: false, reason: 'already', sparks: 0 });

    const b = reloaded.claimSeasonTier(150, NOW);
    expect(b).toMatchObject({ ok: true, tier: 150, sparks: 60, balance: start + 100 });
    const c = reloaded.claimSeasonTier(300, NOW);
    expect(c).toMatchObject({ ok: true, tier: 300, sparks: 100, balance: start + 200 });
    expect(reloaded.current.season.claimed).toEqual([50, 150, 300]);
    expect(reloaded.current.sparks).toBe(start + 200);
    expect(reloaded.current.season.points).toBe(320);

    // Locked and invalid tiers pay nothing.
    expect(reloaded.claimSeasonTier(600, NOW)).toMatchObject({ ok: false, reason: 'not_ready', sparks: 0 });
    expect(reloaded.claimSeasonTier(999, NOW)).toMatchObject({ ok: false, reason: 'invalid', sparks: 0 });
    expect(new SaveStore().current.sparks).toBe(start + 200);
  });

  it('pays exactly 900 SPARKS across all six tiers and never pays a seventh time', () => {
    const store = new SaveStore();
    store.openSeason(NOW);
    store.addSeasonPlay(2000, NOW);
    const start = store.current.sparks;
    let paid = 0;
    for (const tier of SEASON_TIER_POINTS) {
      const out = store.claimSeasonTier(tier, NOW);
      expect(out.ok).toBe(true);
      paid += out.sparks;
    }
    expect(paid).toBe(900);
    expect(store.current.sparks).toBe(start + 900);
    expect(store.current.season.claimed).toEqual([...SEASON_TIER_POINTS]);
    for (const tier of SEASON_TIER_POINTS) {
      expect(store.claimSeasonTier(tier, NOW)).toMatchObject({ ok: false, reason: 'already', sparks: 0 });
    }
    expect(store.current.sparks).toBe(start + 900);
  });
});

describe('rollover auto-claim, paid once, state reset', () => {
  it('auto-claims unclaimed reached tiers on first open after rollover, pays once and resets', () => {
    seedSave({
      sparks: 100,
      sparksAt: 50,
      best: 500,
      season: { id: 1, points: 650, best: 500, claimed: [50, 150], rollover: null },
      updatedAt: 50,
    });
    const store = new SaveStore();
    expect(store.current.season.id).toBe(1);
    // Jump forward to Season 3. Reached but unclaimed: 300 (+100) and 600 (+150).
    const future = START + 2 * SEASON_LENGTH_MS + 60_000;
    const out = store.openSeason(future);
    expect(out).toMatchObject({ rolled: true, initialized: false, paid: 250, paidSeason: 1, changed: true });
    expect(store.current.season).toEqual({
      id: 3,
      points: 0,
      best: 0,
      claimed: [],
      rollover: { season: 1, sparks: 250 },
    });
    expect(store.current.sparks).toBe(350);
    expect(store.current.stats.sparksEarned).toBe(250);

    // Opening again, reloading or claiming the new season pays nothing more.
    expect(store.openSeason(future)).toMatchObject({ rolled: false, paid: 0, changed: false });
    expect(store.current.sparks).toBe(350);
    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBe(350);
    expect(reloaded.openSeason(future)).toMatchObject({ rolled: false, paid: 0 });
    expect(reloaded.current.season.rollover).toEqual({ season: 1, sparks: 250 });
    expect(reloaded.claimSeasonTier(50, future)).toMatchObject({ ok: false, reason: 'not_ready', sparks: 0 });
    expect(reloaded.current.sparks).toBe(350);
  });

  it('pays the full 900 SPARKS when every reached tier was still unclaimed', () => {
    seedSave({
      sparks: 0,
      sparksAt: 50,
      season: { id: 1, points: 1600, best: 800, claimed: [], rollover: null },
    });
    const store = new SaveStore();
    const future = START + 2 * SEASON_LENGTH_MS;
    expect(store.openSeason(future)).toMatchObject({ rolled: true, paid: 900, paidSeason: 1 });
    expect(store.current.season.rollover).toEqual({ season: 1, sparks: 900 });
    expect(store.current.sparks).toBe(900);
    expect(store.current.season.points).toBe(0);
    expect(new SaveStore().openSeason(future).paid).toBe(0);
    expect(storedNow().sparks).toBe(900);
  });

  it('does not repay tiers already claimed in the old season', () => {
    seedSave({
      sparks: 10,
      sparksAt: 50,
      season: { id: 1, points: 1600, best: 1600, claimed: [...SEASON_TIER_POINTS], rollover: null },
    });
    const store = new SaveStore();
    expect(store.openSeason(START + SEASON_LENGTH_MS)).toMatchObject({ rolled: true, paid: 0, paidSeason: 1 });
    expect(store.current.season.rollover).toEqual({ season: 1, sparks: 0 });
    expect(store.current.sparks).toBe(10);
    expect(store.current.season.points).toBe(0);
    expect(store.current.season.claimed).toEqual([]);
  });

  it('a real play after rollover auto-claims the old season and still adds the new points', () => {
    seedSave({
      sparks: 0,
      sparksAt: 50,
      season: { id: CURRENT_ID - 1, points: 150, best: 150, claimed: [], rollover: null },
    });
    const store = new SaveStore();
    store.addSeasonPlay(75, NOW);
    // Old season owed 40 + 60 = 100 SPARKS; new play adds 75 points in the current season.
    expect(store.current.season).toEqual({
      id: CURRENT_ID,
      points: 75,
      best: 75,
      claimed: [],
      rollover: { season: CURRENT_ID - 1, sparks: 100 },
    });
    expect(store.current.sparks).toBe(100);
  });

  it('keeps stored progress when the device clock is behind the stored season', () => {
    seedSave({
      sparks: 50,
      sparksAt: 50,
      season: { id: 2, points: 300, best: 300, claimed: [50], rollover: null },
    });
    const store = new SaveStore();
    const behind = store.openSeason(START + 10_000); // Season 1 time, stored is Season 2
    expect(behind).toMatchObject({ rolled: false, paid: 0 });
    expect(store.current.season).toMatchObject({ id: 2, points: 300, best: 300, claimed: [50] });
    expect(store.current.sparks).toBe(50);
    const view = seasonView(store.current.season, START + 10_000);
    expect(view.info.id).toBe(2);
    expect(view.info.day).toBe(1);
    expect(view.info.daysLeft).toBe(28);
    expect(view.points).toBe(300);

    // When the clock reaches Season 3, the old Season 2 tiers auto-claim once.
    const paid = store.openSeason(START + 2 * SEASON_LENGTH_MS);
    expect(paid).toMatchObject({ rolled: true, paid: 160, paidSeason: 2 });
    expect(store.current.sparks).toBe(210);
  });

  it('old save without season data initializes Season 1 safely when the clock is before the start', () => {
    const old = defaultSave();
    delete (old as Partial<SaveState>).season;
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...old, sparks: 77, sparksAt: 10 }));
    const store = new SaveStore();
    const out = store.openSeason(Date.parse('2020-05-05T00:00:00Z'));
    expect(out).toMatchObject({ initialized: true, rolled: false, paid: 0 });
    expect(store.current.season).toEqual(emptySeasonState(1));
    expect(store.current.sparks).toBe(77);
    const view = seasonView(store.current.season, Date.parse('2020-05-05T00:00:00Z'));
    expect(view.info).toMatchObject({ id: 1, day: 1, daysLeft: 28, endDate: '2026-02-02' });
  });
});

describe('season helpers, sanitize and merge', () => {
  it('lists reached unclaimed tiers and sparks from points only', () => {
    expect(unclaimedReachedTiers(0, []).map((t) => t.points)).toEqual([]);
    expect(unclaimedReachedTiers(650, [50, 150]).map((t) => t.points)).toEqual([300, 600]);
    expect(unclaimedReachedSparks(650, [50, 150])).toBe(250);
    expect(unclaimedReachedSparks(1600, [])).toBe(900);
    expect(unclaimedReachedSparks(1600, SEASON_TIER_POINTS)).toBe(0);
    expect(unclaimedReachedTiers(9999, [...SEASON_TIER_POINTS])).toEqual([]);
  });

  it('sanitizes broken season data without touching other fields', () => {
    const base = defaultSave();
    const dirty = {
      ...base,
      sparks: 333,
      season: {
        id: 5,
        points: -10,
        best: 'not-a-number',
        claimed: [1600, 300, 300, 999, '50', null],
        rollover: { season: 4, sparks: 9999 },
      },
    };
    const clean = sanitizeSave(dirty);
    expect(clean.sparks).toBe(333);
    expect(clean.season).toEqual({
      id: 5,
      points: 0,
      best: 0,
      claimed: [300, 1600],
      rollover: { season: 4, sparks: 900 },
    });
    expect(sanitizeSeason(null)).toEqual(emptySeasonState());
    expect(sanitizeSeason({ id: 1, points: 50, claimed: [50], rollover: { season: 0, sparks: 5 } }).rollover).toBeNull();
    expect(sanitizeSeason({ id: 1, points: 50, best: 99, claimed: [50], rollover: null })).toEqual({
      id: 1,
      points: 50,
      best: 99,
      claimed: [50],
      rollover: null,
    });
  });

  it('adds real-play points without lowering points or best', () => {
    const before = { id: 3, points: 100, best: 90, claimed: [50], rollover: null };
    expect(addSeasonPoints(before, 25)).toEqual({ ...before, points: 125, best: 90 });
    expect(addSeasonPoints(before, 150)).toEqual({ ...before, points: 250, best: 150 });
    expect(addSeasonPoints(before, 0)).toEqual(before);
  });

  it('merges same-season progress with max points/best and claimed union', () => {
    const a = { id: 5, points: 300, best: 200, claimed: [50, 150], rollover: null };
    const b = { id: 5, points: 500, best: 400, claimed: [300], rollover: { season: 4, sparks: 250 } };
    const merged = mergeSeason(a, b);
    expect(merged).toEqual({ id: 5, points: 500, best: 400, claimed: [50, 150, 300], rollover: { season: 4, sparks: 250 } });
    expect(sameSeason(merged, mergeSeason(b, a))).toBe(true);
    // A stale old-season save can never replace a newer season.
    const old = { id: 4, points: 1600, best: 1600, claimed: [50], rollover: null };
    expect(mergeSeason(merged, old)).toEqual(merged);
    expect(mergeSeason(old, merged)).toEqual(merged);
    // Uninitialized saves never erase a real one.
    expect(mergeSeason(emptySeasonState(), merged)).toEqual(merged);
    expect(mergeSeason(merged, emptySeasonState())).toEqual(merged);
  });

  it('merging saves keeps season progress across tabs and sameSave detects it', () => {
    const a = { ...defaultSave(), season: { id: 5, points: 300, best: 200, claimed: [50], rollover: null } };
    const b = { ...defaultSave(), season: { id: 5, points: 500, best: 400, claimed: [150], rollover: null } };
    const merged = mergeSaves(a, b);
    expect(merged.season).toEqual({ id: 5, points: 500, best: 400, claimed: [50, 150], rollover: null });
    expect(sameSeason(a.season, merged.season)).toBe(false);
    expect(sameSeason(merged.season, { ...merged.season, claimed: [50, 150] })).toBe(true);
  });

  it('resetProgress clears season progress like other progress', () => {
    const store = new SaveStore();
    store.openSeason(NOW);
    store.addSeasonPlay(700, NOW);
    store.claimSeasonTier(50, NOW);
    expect(store.current.season.points).toBe(700);
    store.resetProgress(false);
    expect(store.current.season).toEqual(emptySeasonState());
    expect(store.current.sparks).toBe(40); // KEEP keeps sparks earned so far
  });

  it('openSeasonState handles uninitialized, current, past and future states purely', () => {
    const current = { id: CURRENT_ID, points: 120, best: 100, claimed: [50], rollover: null };
    const same = openSeasonState(current, NOW);
    expect(same).toMatchObject({ rolled: false, initialized: false, paid: 0, changed: false });
    expect(sameSeason(same.season, current)).toBe(true);
    const init = openSeasonState(emptySeasonState(), NOW);
    expect(init).toMatchObject({ initialized: true, rolled: false, paid: 0, changed: true });
    expect(init.season).toEqual(emptySeasonState(CURRENT_ID));
    const past = openSeasonState({ id: 1, points: 650, best: 500, claimed: [50], rollover: null }, NOW);
    expect(past).toMatchObject({ rolled: true, paid: 310, paidSeason: 1 });
    expect(past.season).toEqual({ id: CURRENT_ID, points: 0, best: 0, claimed: [], rollover: { season: 1, sparks: 310 } });
    const ahead = openSeasonState({ id: CURRENT_ID + 2, points: 90, best: 90, claimed: [], rollover: null }, NOW);
    expect(ahead).toMatchObject({ rolled: false, paid: 0, changed: false });
    expect(ahead.season.id).toBe(CURRENT_ID + 2);
  });
});

// ---------------------------------------------------------------------------
// Season Track UI and markup / CSS
// ---------------------------------------------------------------------------

const MARKUP = `
<button id="season-name-en"></button><button id="season-name-zh"></button>
<p id="season-day-en"></p><p id="season-day-zh"></p>
<b id="season-points-en"></b><span id="season-points-zh"></span>
<span id="season-best-en"></span><span id="season-best-zh"></span>
<div id="season-rollover" hidden><span id="season-rollover-en"></span><span id="season-rollover-zh"></span></div>
<span id="season-next-en"></span><span id="season-next-zh"></span>
<div id="season-bar" role="progressbar"><i id="season-bar-fill"></i></div>
<ul id="season-list"></ul>
<p id="season-status" role="status" aria-live="polite"></p>
<button id="btn-season-close" type="button"></button>
<button id="btn-season-back" type="button"></button>`;

let activeSeasonUI: SeasonUI | null = null;

beforeEach(() => {
  document.body.innerHTML = MARKUP;
});

afterEach(() => {
  activeSeasonUI?.destroy();
  activeSeasonUI = null;
  document.body.innerHTML = '';
});

function mountSeasonUI(onClaim = vi.fn(), onBack = vi.fn()) {
  const ui = new SeasonUI({ onClaim, onBack });
  activeSeasonUI = ui;
  return { ui, onClaim, onBack };
}

function tierRow(points: number): HTMLLIElement {
  const li = document.querySelector<HTMLLIElement>(`#season-list .season-tier[data-tier="${points}"]`);
  if (!li) throw new Error(`missing tier ${points}`);
  return li;
}

function tierButton(points: number): HTMLButtonElement {
  const btn = tierRow(points).querySelector<HTMLButtonElement>('button.season-claim');
  if (!btn) throw new Error(`missing claim button ${points}`);
  return btn;
}

describe('Season Track markup, labels and CSS', () => {
  it('adds one Home row and one Daily Hub row with the same English/Chinese label', () => {
    const menu = HTML.slice(HTML.indexOf('id="screen-menu"'), HTML.indexOf('id="screen-duel"'));
    expect(menu).toContain('id="btn-season"');
    expect(menu).toContain('menu-shop--season');
    expect(menu).toContain('<span class="i18n-en">SEASON</span> <span class="menu-season-zh" lang="zh-CN">赛季</span>');
    const daily = HTML.slice(HTML.indexOf('id="screen-daily"'), HTML.indexOf('id="screen-season"'));
    expect(daily).toContain('id="btn-season-hub"');
    expect(daily).toContain('<span class="i18n-en">SEASON</span> <span lang="zh-CN">赛季</span>');
    // Both entries show the same two words in the same order.
    const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const home = strip(menu.slice(menu.indexOf('<button id="btn-season"'), menu.indexOf('<button id="btn-levels"')));
    const hub = strip(daily.slice(daily.indexOf('<button id="btn-season-hub"'), daily.indexOf('id="daily-status"')));
    expect(home).toBe('SEASON 赛季');
    expect(hub).toContain('SEASON 赛季');
    // No launch popup, notification or timer markup for the season screen.
    expect(HTML).toContain('id="screen-season"');
    expect(HTML).not.toMatch(/id="screen-season"[^>]*class="[^"]*show/);
    expect(HTML).toContain('class="screen screen--overlay screen--season"');
    expect(daily).toContain('lang="zh-CN"');
  });

  it('keeps the fixed tiers, rewards, six bar marks and exact required strings', async () => {
    const seasonHtml = HTML.slice(HTML.indexOf('id="screen-season"'), HTML.indexOf('id="screen-shop"'));
    expect(seasonHtml).not.toContain('<img');
    expect(seasonHtml).toContain('<svg');
    expect(seasonHtml).not.toMatch(/countdown|timer|tick|clock|setInterval|setTimeout/i);
    for (const value of SEASON_TIER_POINTS) {
      expect(seasonHtml.match(new RegExp(`data-points="${value}"`, 'g'))?.length).toBe(1);
    }
    expect(seasonHtml.match(/class="season-bar__mark"/g)).toHaveLength(6);
    expect(seasonHtml).toContain('SEASON TRACK');
    expect(seasonHtml).toContain('赛季进度');
    expect(seasonHtml).toContain('lang="zh-CN"');
    expect(seasonHtml).toContain('Up to 900 SPARKS per season.');
    expect(seasonHtml).toContain('每赛季最多 900 火花。');
    // The exact required strings exist in the UI source with their bilingual pair.
    const uiSource = readFileSync(path.join(ROOT, 'src/ui/season.ts'), 'utf8');
    expect(uiSource).toContain('Best this season: ${view.best} pts');
    expect(uiSource).toContain('本赛季最佳：${view.best} 分');
    expect(uiSource).toContain('Last season rewards: +${view.rollover.sparks} SPARKS');
    expect(uiSource).toContain('上赛季奖励：+${view.rollover.sparks} 火花');
    // Season UI has no timers.
    expect(uiSource).not.toMatch(/setInterval|setTimeout/);
  });

  it('keeps the calm CSS: wraps at 200% text, 343 px/740 px, Chinese and Reduce Motion', () => {
    const marker = CSS.indexOf('SEASON TRACK (calm static screen');
    expect(marker).toBeGreaterThan(0);
    const block = CSS.slice(CSS.lastIndexOf('/*', marker));
    expect(block).not.toContain('@keyframes');
    const stripped = block
      .replace(/animation:\s*none\s*!important;/g, '')
      .replace(/transition:\s*none\s*!important;/g, '');
    expect(stripped).not.toContain('animation:');
    expect(stripped).not.toContain('transition:');
    expect(block).toContain('overflow-wrap: anywhere');
    expect(block).toContain('flex-wrap: wrap');
    expect(block).toContain('min-width: 0');
    expect(block).toContain('overflow-y: auto');
    expect(block).toContain('overflow-x: hidden');
    expect(block).toContain('@media (max-width: 640px)');
    expect(block).toContain('@media (min-width: 760px)');
    expect(block).toContain('grid-template-columns: repeat(8, minmax(0, 1fr))');
    expect(block).toContain('min-height: 44px');
    expect(block).toContain('@media (prefers-reduced-motion: reduce)');
    expect(block).toContain("#app[data-reduce-motion='true'] .screen--season");
    expect(block).toContain('animation: none !important;');
    expect(block).toContain('transition: none !important;');
    // Tier labels, rewards and claim buttons wrap; nothing uses nowrap to clip them.
    const tierCss = block.slice(block.indexOf('.season-tier {'));
    expect(tierCss).toContain('flex-wrap: wrap');
    expect(tierCss).toContain('overflow-wrap: anywhere');
    expect(tierCss.slice(0, tierCss.indexOf('.season-claim {'))).not.toContain('white-space: nowrap');
    // Chinese labels are present in markup and generated rows.
    expect(HTML).toContain('lang="zh-CN"');
  });
});

describe('SeasonUI render and claim taps', () => {
  const state = {
    id: CURRENT_ID,
    points: 700,
    best: 420,
    claimed: [50],
    rollover: { season: 1, sparks: 250 },
  };

  it('renders season name/number, day line, points, best, pending rollover, next tier, bar and six rows', () => {
    const { ui } = mountSeasonUI();
    const info = seasonInfo(NOW);
    const view = ui.render(state, NOW);
    expect(view.info.id).toBe(CURRENT_ID);
    expect(document.getElementById('season-name-en')?.textContent).toBe(`Season ${CURRENT_ID}`);
    expect(document.getElementById('season-name-zh')?.textContent).toBe(`第 ${CURRENT_ID} 赛季`);
    const dayEn = document.getElementById('season-day-en')?.textContent || '';
    const dayZh = document.getElementById('season-day-zh')?.textContent || '';
    expect(dayEn).toContain(`Day ${info.day} of 28`);
    expect(dayEn).toContain(`Ends ${info.endDate} (UTC+8)`);
    expect(dayEn).toContain(`${info.daysLeft} day`);
    expect(dayZh).toContain(`第 ${info.day} 天 / 共 28 天`);
    expect(dayZh).toContain(`结束日期 ${info.endDate}（UTC+8）`);
    expect(dayZh).toContain(`剩余 ${info.daysLeft} 天`);
    expect(document.getElementById('season-points-en')?.textContent).toBe('Season points: 700');
    expect(document.getElementById('season-points-zh')?.textContent).toBe('赛季积分：700');
    expect(document.getElementById('season-best-en')?.textContent).toBe('Best this season: 420 pts');
    expect(document.getElementById('season-best-zh')?.textContent).toBe('本赛季最佳：420 分');
    expect(document.getElementById('season-rollover')?.hidden).toBe(false);
    expect(document.getElementById('season-rollover-en')?.textContent).toBe('Last season rewards: +250 SPARKS');
    expect(document.getElementById('season-rollover-zh')?.textContent).toBe('上赛季奖励：+250 火花');
    expect(document.getElementById('season-next-en')?.textContent).toBe('Next tier: 300 more points for +220 SPARKS');
    expect(document.getElementById('season-next-zh')?.textContent).toBe('下一档：还差 300 分，可领 +220 火花');
    expect((document.getElementById('season-bar-fill') as HTMLElement).style.width).toBe('43.750%');
    expect(document.getElementById('season-bar')?.getAttribute('aria-valuenow')).toBe('700');
    expect(document.querySelectorAll('#season-list .season-tier')).toHaveLength(6);
    expect(Array.from(document.querySelectorAll<HTMLLIElement>('#season-list .season-tier')).map((el) => el.dataset.tier)).toEqual([
      '50',
      '150',
      '300',
      '600',
      '1000',
      '1600',
    ]);
    // Tier 50 is claimed; 150/300/600 are claimable; 1000/1600 are locked.
    expect(tierButton(50).disabled).toBe(true);
    expect(tierButton(50).textContent).toContain('Claimed');
    expect(tierButton(50).textContent).toContain('已领取');
    for (const p of [150, 300, 600]) {
      expect(tierButton(p).disabled).toBe(false);
      expect(tierButton(p).textContent).toContain('Claim');
      expect(tierButton(p).textContent).toContain('领取');
    }
    for (const p of [1000, 1600]) {
      expect(tierButton(p).disabled).toBe(true);
      expect(tierButton(p).textContent).toContain('Locked');
      expect(tierButton(p).textContent).toContain('未达成');
    }
    expect(tierRow(150).textContent).toContain('150 pts');
    expect(tierRow(150).textContent).toContain('150 分');
    expect(tierRow(150).textContent).toContain('+60 SPARKS');
    expect(tierRow(150).textContent).toContain('+60 火花');
    expect(tierButton(150).getAttribute('aria-label')).toContain('领取 150 分档位');
    expect(tierButton(150).querySelector('.season-claim__zh')?.getAttribute('lang')).toBe('zh-CN');
  });

  it('routes one claim tap per tier and ignores disabled claimed/locked buttons', () => {
    const onClaim = vi.fn();
    const { ui } = mountSeasonUI(onClaim);
    ui.render(state, NOW);
    tierButton(150).click();
    expect(onClaim).toHaveBeenCalledTimes(1);
    expect(onClaim).toHaveBeenCalledWith(150);
    tierButton(300).click();
    expect(onClaim).toHaveBeenLastCalledWith(300);
    expect(onClaim).toHaveBeenCalledTimes(2);
    tierButton(50).click(); // claimed -> disabled -> ignored
    tierButton(1000).click(); // locked -> disabled -> ignored
    expect(onClaim).toHaveBeenCalledTimes(2);
  });

  it('switches a claimed tier to disabled Claimed after re-render and hides the pending line when null', () => {
    const { ui } = mountSeasonUI();
    ui.render({ ...state, points: 0, best: 0, claimed: [], rollover: null }, NOW);
    expect(document.getElementById('season-rollover')?.hidden).toBe(true);
    expect(document.getElementById('season-rollover-en')?.textContent).toBe('');
    expect(document.getElementById('season-next-en')?.textContent).toBe('Next tier: 50 more points for +40 SPARKS');
    expect(document.getElementById('season-next-zh')?.textContent).toBe('下一档：还差 50 分，可领 +40 火花');
    expect(Array.from(document.querySelectorAll<HTMLButtonElement>('#season-list button.season-claim')).every((b) => b.disabled)).toBe(true);

    ui.render({ ...state, points: 1700, best: 900, claimed: [], rollover: null }, NOW);
    expect(document.getElementById('season-next-en')?.textContent).toBe('All tiers reached this season.');
    expect(document.getElementById('season-next-zh')?.textContent).toBe('本赛季所有档位已达成。');
    expect((document.getElementById('season-bar-fill') as HTMLElement).style.width).toBe('100.000%');
    expect(Array.from(document.querySelectorAll<HTMLButtonElement>('#season-list button.season-claim')).every((b) => !b.disabled)).toBe(true);

    ui.render({ ...state, points: 700, claimed: [50, 150, 300, 600], rollover: null }, NOW);
    for (const p of [50, 150, 300, 600]) {
      expect(tierButton(p).disabled).toBe(true);
      expect(tierButton(p).textContent).toContain('Claimed');
    }
    expect(tierButton(1000).disabled).toBe(true);
    expect(tierButton(1000).textContent).toContain('Locked');
    expect(tierButton(1000).textContent).not.toContain('Claimed');
  });

  it('announces claim outcomes bilingually in the live region', () => {
    const { ui } = mountSeasonUI();
    ui.render(state, NOW);
    const status = document.getElementById('season-status') as HTMLElement;
    const ok: SeasonClaimOutcome = { ok: true, tier: 150, sparks: 60 };
    ui.announce(ok);
    expect(status.textContent).toContain('+60 SPARKS claimed');
    expect(status.textContent).toContain('已领取 +60 火花');
    ui.announce({ ok: false, tier: 150, sparks: 0, reason: 'already' });
    expect(status.textContent).toContain('Already claimed this season');
    expect(status.textContent).toContain('本赛季已领取');
    ui.announce({ ok: false, tier: 1000, sparks: 0, reason: 'not_ready' });
    expect(status.textContent).toContain('Reach 1000 points first');
    expect(status.textContent).toContain('请先达到 1000 分');
  });

  it('back and close buttons route onBack and never add a claim', () => {
    const onClaim = vi.fn();
    const onBack = vi.fn();
    const { ui } = mountSeasonUI(onClaim, onBack);
    ui.render(state, NOW);
    (document.getElementById('btn-season-back') as HTMLButtonElement).click();
    (document.getElementById('btn-season-close') as HTMLButtonElement).click();
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(onClaim).not.toHaveBeenCalled();
  });
});
