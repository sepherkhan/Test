import { beforeEach, describe, expect, it } from 'vitest';
import {
  SEASON_CONFIG,
  SEASON_MAX_SPARKS,
  SEASON_TIER_POINTS,
  SEASON_TIER_SPARKS,
  SEASON_TIERS,
  emptySeasonState,
  seasonInfo,
  seasonView,
  unclaimedReachedSparks,
} from '../src/game/season';
import { STORAGE_KEYS } from '../src/game/config';
import { SAVE_VERSION, defaultSave, SaveStore, type SaveState } from '../src/game/save';
import {
  SEASON_HISTORY_KEYS,
  cleanupExpiredSeasonClaims,
  readSeasonClaimsMap,
  readSeasonHistory,
} from '../src/game/seasonHistory';

const TZ = '+08:00';
const S1_START = Date.parse(`2027-01-05T00:00:00${TZ}`);
const S1_END = Date.parse(`2027-02-02T00:00:00${TZ}`);
const S1_GRACE_END = Date.parse(`2027-02-09T00:00:00${TZ}`);
const S2_START = S1_END;
const S2_END = Date.parse(`2027-03-02T00:00:00${TZ}`);
const S2_GRACE_END = Date.parse(`2027-03-09T00:00:00${TZ}`);
const MID_S1 = Date.parse(`2027-01-20T12:00:00${TZ}`);
const MID_S2 = Date.parse(`2027-02-20T12:00:00${TZ}`);
const ONE_DAY = 86_400_000;

function seedSave(overrides: Partial<SaveState>): void {
  window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...defaultSave(), ...overrides }));
}

function storedSparks(): number {
  return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) || '{}').sparks;
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('SEASON_CONFIG is the single source for dates and rewards', () => {
  it('has Season 1 and Season 2 dates at 00:00 UTC+8 and the exact tier table', () => {
    expect(SEASON_CONFIG.timezone).toBe('UTC+8');
    expect(SEASON_CONFIG.utcOffsetMinutes).toBe(480);
    expect(SEASON_CONFIG.timeOfDay).toBe('00:00');
    expect(SEASON_CONFIG.graceDays).toBe(7);
    expect(SEASON_CONFIG.seasons.map((s) => [s.id, s.titleEn, s.titleZh, s.start, s.end])).toEqual([
      [1, 'First Light', '霓虹初光', '2027-01-05T00:00:00+08:00', '2027-02-02T00:00:00+08:00'],
      [2, 'Deep Tide', '霓虹潮汐', '2027-02-02T00:00:00+08:00', '2027-03-02T00:00:00+08:00'],
    ]);
    expect(SEASON_TIERS.map((t) => [t.points, t.sparks])).toEqual([
      [50, 40],
      [150, 60],
      [300, 100],
      [600, 150],
      [1000, 220],
      [1600, 330],
    ]);
    expect(SEASON_TIER_POINTS).toEqual([50, 150, 300, 600, 1000, 1600]);
    expect(SEASON_TIER_SPARKS).toEqual([40, 60, 100, 150, 220, 330]);
    expect(SEASON_MAX_SPARKS).toBe(900);
    expect(SEASON_TIER_SPARKS.reduce((a, b) => a + b, 0)).toBe(900);
    const s2 = SEASON_CONFIG.seasons.find((s) => s.id === 2)!;
    expect(s2.badge).toEqual({ id: 'season2_deep_tide', tier: 1600, nameEn: 'Deep Tide', nameZh: '霓虹潮汐' });
    expect(SAVE_VERSION).toBe(3);
  });

  it('maps boundaries and grace dates from the config', () => {
    const s1 = seasonInfo(S1_START);
    expect(s1).toMatchObject({
      id: 1,
      titleEn: 'First Light',
      titleZh: '霓虹初光',
      phase: 'active',
      day: 1,
      daysLeft: 28,
      startDate: '2027-01-05',
      endDate: '2027-02-02',
      graceEndDate: '2027-02-09',
    });
    expect(s1.endMs).toBe(S1_END);
    expect(s1.graceEndMs).toBe(S1_GRACE_END);
    expect(seasonInfo(S1_END - 1)).toMatchObject({ id: 1, phase: 'active', day: 28, daysLeft: 1 });
    const s2 = seasonInfo(S2_START);
    expect(s2).toMatchObject({
      id: 2,
      titleEn: 'Deep Tide',
      titleZh: '霓虹潮汐',
      phase: 'active',
      day: 1,
      daysLeft: 28,
      startDate: '2027-02-02',
      endDate: '2027-03-02',
      graceEndDate: '2027-03-09',
    });
    const ended = seasonInfo(S2_END);
    expect(ended).toMatchObject({ id: 2, phase: 'grace', endDate: '2027-03-02', graceEndDate: '2027-03-09' });
    expect(seasonInfo(S2_GRACE_END)).toMatchObject({ id: 2, phase: 'closed' });
    expect(seasonInfo(Date.parse('2027-01-04T23:59:59+08:00'))).toMatchObject({ id: 1, phase: 'upcoming' });
  });

  it('keeps reward totals and grace maths from one table', () => {
    expect(unclaimedReachedSparks(1600, [])).toBe(900);
    expect(SEASON_TIERS).toHaveLength(6);
    expect(S2_END - S2_START).toBe(28 * ONE_DAY);
    expect(S1_GRACE_END - S1_END).toBe(7 * ONE_DAY);
  });
});

describe('season rollover checks (all five)', () => {
  it('1) boundary at 2027-02-02 00:00 UTC+8: S1 counts stop, S2 track shows, S1 grace stays claimable', () => {
    seedSave({ sparks: 100, sparksAt: 50, season: { id: 1, points: 700, best: 500, claimed: [50], rollover: null } });
    const store = new SaveStore();
    const beforeStart = store.addSeasonPlay(100, S1_END - 1);
    expect(beforeStart.added).toBe(100);
    expect(store.current.season.points).toBe(800);

    const store2 = new SaveStore();
    const opened = store2.openSeason(S2_START);
    expect(opened).toMatchObject({ rolled: true, initialized: false, paid: 0, paidSeason: 0 });
    expect(store2.current.season).toEqual(emptySeasonState(2));
    expect(store2.current.sparks).toBe(100);
    expect(seasonInfo(S2_START)).toMatchObject({ id: 2, titleEn: 'Deep Tide', phase: 'active' });

    // S1 is snapshotted for grace; S2 starts fresh.
    const map = readSeasonClaimsMap();
    expect(map['1']).toEqual({ points: 800, claimed: [50] });
    expect(map['2']).toEqual({ points: 0, claimed: [] });
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasons)).toBe('0');
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonBest)).toBe('0');

    // New play counts for S2 only; S1 earned points stay unchanged.
    const s2Play = store2.addSeasonPlay(60, S2_START + 1000);
    expect(s2Play.added).toBe(60);
    expect(store2.current.season).toMatchObject({ id: 2, points: 60, best: 60 });
    expect(readSeasonClaimsMap()['1']?.points).toBe(800);

    // S1 earned unclaimed rewards remain claimable during grace.
    const graceClaim = store2.claimSeasonTier(150, S2_START + 2000, 1);
    expect(graceClaim).toMatchObject({ ok: true, tier: 150, sparks: 60, seasonId: 1, balance: 160 });
    expect(readSeasonClaimsMap()['1']?.claimed).toEqual([50, 150]);

    const view = seasonView(store2.current.season, S2_START + 3000, readSeasonClaimsMap());
    expect(view.info).toMatchObject({ id: 2, titleEn: 'Deep Tide', phase: 'active' });
    expect(view.points).toBe(60);
    expect(view.grace).toMatchObject({ seasonId: 1, status: 'grace', points: 800, claimed: [50, 150] });
    expect(view.grace?.info.endDate).toBe('2027-02-02');
    expect(view.grace?.info.graceEndDate).toBe('2027-02-09');
  });

  it('2) clock back to January: earned S1 rewards stay, no second claim', () => {
    seedSave({ sparks: 0, sparksAt: 50, season: { id: 1, points: 1600, best: 1600, claimed: [], rollover: null } });
    const store = new SaveStore();
    const first = store.claimSeasonTier(1600, MID_S1);
    expect(first).toMatchObject({ ok: true, tier: 1600, sparks: 330, balance: 330, seasonId: 1 });
    expect(store.current.season.claimed).toEqual([1600]);
    expect(readSeasonClaimsMap()['1']?.claimed).toEqual([1600]);

    // Open S2, then set the device clock back to January.
    const store2 = new SaveStore();
    expect(store2.openSeason(S2_START)).toMatchObject({ rolled: true });
    expect(store2.current.season.id).toBe(2);
    expect(readSeasonClaimsMap()['1']?.claimed).toEqual([1600]);

    const reopened = new SaveStore();
    expect(reopened.openSeason(MID_S1)).toMatchObject({ rolled: false });
    expect(reopened.current.season.id).toBe(2);
    const againExplicit = reopened.claimSeasonTier(1600, MID_S1, 1);
    expect(againExplicit).toMatchObject({ ok: false, reason: 'already', sparks: 0, balance: 330 });
    const againImplicit = reopened.claimSeasonTier(1600, MID_S1);
    expect(againImplicit).toMatchObject({ ok: false, reason: 'already', sparks: 0, balance: 330 });
    expect(reopened.current.sparks).toBe(330);
    expect(readSeasonClaimsMap()['1']?.claimed).toEqual([1600]);
    const view = seasonView(reopened.current.season, MID_S1, readSeasonClaimsMap());
    expect(view.info.id).toBe(2);
    expect(view.clockBehind).toBe(true);
    expect(view.grace?.seasonId).toBe(1);
    expect(view.grace?.claimed).toEqual([1600]);
    expect(view.grace?.tiers.find((t) => t.points === 1600)).toMatchObject({ reached: true, claimed: true, claimable: false });
  });

  it('3) grace expiry at 2027-02-09 00:00 UTC+8: unclaimed rewards gone, closed state', () => {
    seedSave({ sparks: 50, sparksAt: 50, season: { id: 1, points: 700, best: 500, claimed: [50], rollover: null } });
    const store = new SaveStore();
    expect(store.openSeason(S2_START)).toMatchObject({ rolled: true });
    expect(readSeasonClaimsMap()['1']).toEqual({ points: 700, claimed: [50] });

    // Before expiry: still open.
    expect(store.claimSeasonTier(150, S1_GRACE_END - 1, 1)).toMatchObject({ ok: true, sparks: 60 });
    // Reset an unclaimed tier for the expiry check.
    seedSave({ sparks: 50, sparksAt: 50, season: { id: 1, points: 700, best: 500, claimed: [50], rollover: null } });
    const store2 = new SaveStore();
    store2.openSeason(S2_START);
    const expired = new SaveStore();
    expired.openSeason(S1_GRACE_END);
    expect(readSeasonClaimsMap()['1']).toBeUndefined();
    expect(readSeasonClaimsMap()['2']).toEqual({ points: 0, claimed: [] });
    const claim = expired.claimSeasonTier(150, S1_GRACE_END, 1);
    expect(claim).toMatchObject({ ok: false, reason: 'closed', sparks: 0, balance: 50 });
    expect(expired.current.sparks).toBe(50);
    expect(expired.openSeason(S1_GRACE_END)).toMatchObject({ rolled: false, changed: false });
    expect(expired.claimSeasonTier(150, S1_GRACE_END)).toMatchObject({ ok: false, sparks: 0 });
    expect(expired.current.sparks).toBe(50);

    // Jump straight from an S1 save past grace: S1 entry is not kept.
    seedSave({ sparks: 50, sparksAt: 50, season: { id: 1, points: 700, best: 500, claimed: [50], rollover: null } });
    const jumped = new SaveStore();
    expect(jumped.openSeason(S1_GRACE_END)).toMatchObject({ rolled: true });
    expect(readSeasonClaimsMap()['1']).toBeUndefined();
    expect(readSeasonClaimsMap()['2']).toEqual({ points: 0, claimed: [] });
    expect(cleanupExpiredSeasonClaims(2, S1_GRACE_END)).toBe(false);

    const view = seasonView(jumped.current.season, S1_GRACE_END, readSeasonClaimsMap());
    expect(view.grace).toMatchObject({ seasonId: 1, status: 'closed' });
    expect(view.grace?.tiers.every((t) => !t.claimable)).toBe(true);
  });

  it('4) no double claim: claim tier 6, reload, claim again; SPARKS rise once', () => {
    seedSave({ sparks: 0, sparksAt: 50, season: { id: 1, points: 1600, best: 1600, claimed: [], rollover: null } });
    const store = new SaveStore();
    store.openSeason(MID_S1);
    const before = store.current.sparks;
    const first = store.claimSeasonTier(1600, MID_S1, 1);
    expect(first).toMatchObject({ ok: true, tier: 1600, sparks: 330, balance: before + 330 });
    expect(store.current.sparks).toBe(before + 330);
    expect(store.current.season.claimed).toEqual([1600]);

    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBe(before + 330);
    expect(reloaded.current.season.claimed).toEqual([1600]);
    const second = reloaded.claimSeasonTier(1600, MID_S1, 1);
    expect(second).toMatchObject({ ok: false, reason: 'already', sparks: 0 });
    expect(second.balance).toBe(before + 330);
    expect(reloaded.current.sparks).toBe(before + 330);
    expect(storedSparks()).toBe(before + 330);
    expect(readSeasonClaimsMap()['1']?.claimed).toEqual([1600]);
  });

  it('4b) Season 2 tier 6 pays 330 once, gives the free badge with 0 SPARKS, and never pays twice', () => {
    seedSave({ sparks: 0, sparksAt: 50, season: { id: 2, points: 1600, best: 1600, claimed: [], rollover: null } });
    const store = new SaveStore();
    store.openSeason(MID_S2);
    const before = store.current.sparks;
    const first = store.claimSeasonTier(1600, MID_S2);
    expect(first).toMatchObject({ ok: true, tier: 1600, sparks: 330, seasonId: 2, balance: before + 330 });
    const badge = store.current.badges.find((b) => b.id === 'season2_deep_tide');
    expect(badge).toBeTruthy();
    expect(store.current.badges.filter((b) => b.id === 'season2_deep_tide')).toHaveLength(1);
    // The badge adds no SPARKS and no crate value: only the 330 tier reward moved.
    expect(store.current.sparks).toBe(before + 330);
    const reloaded = new SaveStore();
    expect(reloaded.claimSeasonTier(1600, MID_S2)).toMatchObject({ ok: false, reason: 'already', sparks: 0 });
    expect(reloaded.current.sparks).toBe(before + 330);
    expect(reloaded.current.badges.filter((b) => b.id === 'season2_deep_tide')).toHaveLength(1);

    // All six S2 tiers still total 900 SPARKS (badge is 0).
    seedSave({ sparks: 0, sparksAt: 50, season: { id: 2, points: 2000, best: 2000, claimed: [], rollover: null } });
    const full = new SaveStore();
    full.openSeason(MID_S2);
    let paid = 0;
    for (const tier of SEASON_TIER_POINTS) {
      const out = full.claimSeasonTier(tier, MID_S2);
      expect(out.ok).toBe(true);
      paid += out.sparks;
    }
    expect(paid).toBe(900);
    expect(full.current.sparks).toBe(900);
    expect(full.current.badges.filter((b) => b.id === 'season2_deep_tide')).toHaveLength(1);
  });

  it('5) old save with no season keys starts clean, no crash and keeps the balance', () => {
    const old = defaultSave();
    delete (old as Partial<SaveState>).season;
    window.localStorage.setItem(
      STORAGE_KEYS.save,
      JSON.stringify({ ...old, best: 8800, sparks: 640, sparksAt: 50, updatedAt: 50 }),
    );
    const store = new SaveStore();
    expect(store.current.best).toBe(8800);
    expect(store.current.sparks).toBe(640);
    expect(store.current.season).toEqual(emptySeasonState(0));
    const out = store.openSeason(MID_S1);
    expect(out).toMatchObject({ initialized: true, rolled: false, paid: 0, paidSeason: 0 });
    expect(store.current.season).toEqual(emptySeasonState(1));
    expect(store.current.sparks).toBe(640);
    expect(store.current.best).toBe(8800);
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonClaims)).toBeNull();
    expect(store.openSeason(MID_S1)).toMatchObject({ initialized: false, rolled: false, changed: false });
    expect(store.current.sparks).toBe(640);

    // Old save with no season keys opened during S2 starts clean in S2.
    window.localStorage.clear();
    const old2 = defaultSave();
    delete (old2 as Partial<SaveState>).season;
    window.localStorage.setItem(
      STORAGE_KEYS.save,
      JSON.stringify({ ...old2, sparks: 777, sparksAt: 50, updatedAt: 50 }),
    );
    const store2 = new SaveStore();
    expect(store2.openSeason(MID_S2)).toMatchObject({ initialized: true, rolled: false });
    expect(store2.current.season).toEqual(emptySeasonState(2));
    expect(store2.current.sparks).toBe(777);
  });
});

describe('season end, grace and closed windows', () => {
  it('stops counts at S2 end, keeps S2 grace claims open, then closes at S2 grace end', () => {
    seedSave({ sparks: 10, sparksAt: 50, season: { id: 2, points: 700, best: 500, claimed: [50], rollover: null } });
    const store = new SaveStore();
    store.openSeason(S2_END - 1);
    expect(store.addSeasonPlay(50, S2_END)).toMatchObject({ added: 0 });
    expect(store.current.season.points).toBe(700);
    expect(seasonInfo(S2_END).phase).toBe('grace');
    const view = seasonView(store.current.season, S2_END, readSeasonClaimsMap());
    expect(view.ended).toBe(true);
    expect(view.closed).toBe(false);
    expect(view.tiers.find((t) => t.points === 150)).toMatchObject({ reached: true, claimable: true });
    expect(view.tiers.find((t) => t.points === 1000)).toMatchObject({ reached: false, claimable: false });

    const claim = store.claimSeasonTier(150, S2_END + ONE_DAY);
    expect(claim).toMatchObject({ ok: true, tier: 150, sparks: 60, balance: 70, seasonId: 2 });

    const afterGrace = new SaveStore();
    afterGrace.openSeason(S2_GRACE_END);
    expect(afterGrace.claimSeasonTier(300, S2_GRACE_END)).toMatchObject({ ok: false, reason: 'closed', sparks: 0 });
    expect(afterGrace.current.sparks).toBe(70);
    const closedView = seasonView(afterGrace.current.season, S2_GRACE_END, readSeasonClaimsMap());
    expect(closedView.closed).toBe(true);
    expect(closedView.tiers.every((t) => !t.claimable)).toBe(true);
    expect(closedView.grace).toBeNull();
  });

  it('old legacy season ids above the configured seasons reset cleanly without touching SPARKS', () => {
    seedSave({ sparks: 200, sparksAt: 50, season: { id: 13, points: 500, best: 500, claimed: [50], rollover: null } });
    const store = new SaveStore();
    const out = store.openSeason(MID_S1);
    expect(out).toMatchObject({ rolled: true, paid: 0 });
    expect(store.current.season).toEqual(emptySeasonState(1));
    expect(store.current.sparks).toBe(200);
    expect(readSeasonHistory().seasonClaims).toBe(0);
  });
});
