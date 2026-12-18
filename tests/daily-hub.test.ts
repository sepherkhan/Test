import { beforeEach, describe, expect, it } from 'vitest';
import { applyCheatCode } from '../src/cheats';
import { encodeSaveCode, importSaveCode } from '../src/backupCode';
import { STORAGE_KEYS } from '../src/game/config';
import { CRATE_IDS, getCrate } from '../src/game/crates';
import {
  DAILY_REWARD,
  addHubDays,
  claimDailyHub,
  dailyHubView,
  freeBoxCrateFor,
  emptyDailyHub,
  hasHubClaim,
  hubDateKey,
  hubDayNumber,
  isHubDateKey,
  markDailyActivity,
  mergeDailyHub,
  msToNextHubDay,
  previousHubDay,
  sameDailyHub,
  sanitizeDailyHub,
  sparksForStreakDay,
  nextStreakDay,
  type DailyHubClaimId,
  type DailyHubState,
} from '../src/game/daily';
import { badgeProgress } from '../src/game/badges';
import { DUPLICATE_REFUND } from '../src/game/loot';
import { defaultSave, SaveStore, sanitizeSave, sameSave, type SaveState } from '../src/game/save';
import { ALL_SKINS, crateSkins, getSkin } from '../src/game/skins';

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

function stored(): SaveState {
  return sanitizeSave(JSON.parse(storage.getItem(STORAGE_KEYS.save) as string));
}

beforeEach(() => {
  storage.clear();
});

const DAY1 = '2026-12-15';

describe('UTC+8 day rule', () => {
  it('starts a new day at 00:00 UTC+8', () => {
    expect(hubDateKey(Date.UTC(2026, 11, 15, 15, 59, 59))).toBe('2026-12-15');
    expect(hubDateKey(Date.UTC(2026, 11, 15, 16, 0, 0))).toBe('2026-12-16');
    expect(msToNextHubDay(Date.UTC(2026, 11, 15, 15, 59, 59))).toBe(1000);
    expect(msToNextHubDay(Date.UTC(2026, 11, 15, 16, 0, 0))).toBe(86_400_000);
    expect(isHubDateKey('2026-12-15')).toBe(true);
    expect(isHubDateKey('2026-02-30')).toBe(false);
    expect(isHubDateKey('today')).toBe(false);
  });

  it('moves between date keys across months and years', () => {
    expect(previousHubDay('2026-03-01')).toBe('2026-02-28');
    expect(previousHubDay('2027-01-01')).toBe('2026-12-31');
    expect(addHubDays('2026-12-31', 2)).toBe('2027-01-02');
    expect(hubDayNumber('2026-12-16') - hubDayNumber('2026-12-15')).toBe(1);
  });
});

describe('rewards fixed by the brief', () => {
  it('keeps the exact SPARKS reward values', () => {
    expect(DAILY_REWARD.challenge).toBe(100);
    expect(DAILY_REWARD.questLevel).toBe(20);
    expect(DAILY_REWARD.questCrate).toBe(35);
    expect(DAILY_REWARD.questQuick).toBe(55);
    expect(DAILY_REWARD.questBonus).toBe(150);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 14, 15, 21, 30].map((d) => sparksForStreakDay(d))).toEqual([10, 20, 30, 40, 50, 60, 80, 20, 20, 20, 20, 20]);
  });

  it('rotates the free box crate across every crate, one per UTC+8 day', () => {
    const seen = new Set<string>();
    let day = '2026-12-01';
    for (let i = 0; i < CRATE_IDS.length; i++) {
      const crate = freeBoxCrateFor(day);
      expect(CRATE_IDS).toContain(crate);
      seen.add(crate);
      day = addHubDays(day, 1);
    }
    expect(seen.size).toBe(CRATE_IDS.length);
    expect(freeBoxCrateFor(day)).toBe(freeBoxCrateFor('2026-12-01'));
    expect(getCrate(freeBoxCrateFor(DAY1)).name.length).toBeGreaterThan(0);
  });
});

describe('fresh save and migration', () => {
  it('starts with an empty hub and pays nothing', () => {
    const store = new SaveStore();
    expect(store.current.sparks).toBe(0);
    expect(store.current.dailyHub).toEqual(emptyDailyHub());
    expect(store.current.dailyHub.claims).toEqual([]);
    expect(store.current.daily).toEqual([]);
  });

  it('migrates an existing save with 0 SPARKS paid, no inferred streak and old keys kept', () => {
    const old = {
      ...defaultSave(),
      best: 8800,
      sparks: 640,
      sparksAt: 100,
      owned: ['ship-starhopper', 'animal-tabby-cat'],
      skin: 'animal-tabby-cat',
      daily: ['2026-12-13', '2026-12-14'],
      updatedAt: 100,
    };
    delete (old as Partial<SaveState>).dailyHub;
    storage.setItem(STORAGE_KEYS.save, JSON.stringify(old));
    const store = new SaveStore();
    expect(store.current.sparks).toBe(640);
    expect(store.current.best).toBe(8800);
    expect(store.current.daily).toEqual(['2026-12-13', '2026-12-14']);
    expect(store.current.owned.slice().sort()).toEqual(['animal-tabby-cat', 'ship-starhopper']);
    // Old daily bonus dates prove no Daily Hub claim and no streak.
    expect(store.current.dailyHub).toEqual(emptyDailyHub());
    expect(store.current.dailyHub.streak).toBe(0);
    expect(store.current.dailyHub.lastStreakDate).toBe('');
    expect(hasHubClaim(store.current.dailyHub, 'sparks', '2026-12-13')).toBe(false);
    expect(hasHubClaim(store.current.dailyHub, 'sparks', '2026-12-14')).toBe(false);
    const once = storage.getItem(STORAGE_KEYS.save);
    const again = new SaveStore();
    expect(again.current.dailyHub).toEqual(emptyDailyHub());
    expect(again.current.sparks).toBe(640);
    expect(storage.getItem(STORAGE_KEYS.save)).toBe(once);
  });

  it('drops broken hub data without touching sparks, skins or other fields', () => {
    const base = defaultSave();
    const dirty = {
      ...base,
      sparks: 333,
      dailyHub: {
        claims: [
          { id: 'sparks', date: 'bad-date', at: 5 },
          { id: 'not_a_claim', date: DAY1, at: 5 },
          { id: 'sparks', date: DAY1, at: 50 },
          { id: 'sparks', date: DAY1, at: 40 },
        ],
        streak: 999999,
        lastStreakDate: 'nope',
        activity: { level: 12, crate: DAY1, quick: null },
      },
    };
    const clean = sanitizeSave(dirty);
    expect(clean.sparks).toBe(333);
    expect(clean.dailyHub.claims).toEqual([{ id: 'sparks', date: DAY1, at: 40 }]);
    // A streak without a real last-claim date is not kept.
    expect(clean.dailyHub.streak).toBe(0);
    expect(clean.dailyHub.lastStreakDate).toBe('');
    expect(clean.dailyHub.activity).toEqual({ level: '', crate: DAY1, quick: '' });
    expect(sanitizeDailyHub(null)).toEqual(emptyDailyHub());
    expect(sanitizeDailyHub('x')).toEqual(emptyDailyHub());
  });
});

describe('claim idempotence', () => {
  it('never pays the same claim twice (double tap)', () => {
    const store = new SaveStore();
    const first = store.dailyClaim('sparks', DAY1, 1, 1000);
    expect(first.ok).toBe(true);
    expect(first.sparks).toBe(10);
    const second = store.dailyClaim('sparks', DAY1, 2, 1100);
    expect(second.ok).toBe(false);
    expect(second.reason).toBe('already');
    expect(second.sparks).toBe(0);
    // 10 claim SPARKS plus the 20 SPARKS First Daily (ach_daily_1) badge.
    expect(store.current.sparks).toBe(30);
    expect(store.current.dailyHub.claims).toHaveLength(1);
    expect(store.current.dailyHub.claims[0]).toMatchObject({ id: 'sparks', date: DAY1, at: 1000 });
  });

  it('a reload keeps claimed items claimed and pays nothing more', () => {
    const store = new SaveStore();
    store.dailyClaim('sparks', DAY1, 1, 1000);
    store.dailyClaim('free_box', DAY1, 7, 1001);
    const before = store.current;
    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBe(before.sparks);
    expect(sameDailyHub(reloaded.current.dailyHub, before.dailyHub)).toBe(true);
    expect(reloaded.current.dailyHub.claims.map((c) => c.id)).toEqual(['free_box', 'sparks']);
    const again = reloaded.dailyClaim('sparks', DAY1, 1, 2000);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('already');
    expect(reloaded.current.sparks).toBe(before.sparks);
  });

  it('two tabs never pay the same claim twice', () => {
    const storeA = new SaveStore();
    const storeB = new SaveStore(); // stale memory from before any claim
    const a = storeA.dailyClaim('sparks', DAY1, 1, 1000);
    expect(a.ok).toBe(true);
    const b = storeB.dailyClaim('sparks', DAY1, 2, 1001);
    expect(b.ok).toBe(false);
    expect(b.reason).toBe('already');
    expect(storeB.current.sparks).toBe(30);
    expect(stored().sparks).toBe(30);
    expect(stored().dailyHub.claims).toHaveLength(1);

    const fa = storeA.dailyClaim('free_box', DAY1, 11, 1002);
    expect(fa.ok).toBe(true);
    const ownedAfterA = stored().owned.slice().sort();
    const sparksAfterA = stored().sparks;
    const fb = storeB.dailyClaim('free_box', DAY1, 12, 1003);
    expect(fb.ok).toBe(false);
    expect(fb.reason).toBe('already');
    expect(stored().owned.slice().sort()).toEqual(ownedAfterA);
    expect(stored().sparks).toBe(sparksAfterA);
  });
});

describe('Daily SPARKS streak', () => {
  it('pays 1..7 unchanged, then 20 for 8..14 and wraps 14 to 8, showing streak and today amount', () => {
    const store = new SaveStore();
    const days = Array.from({ length: 21 }, (_, i) => addHubDays('2026-12-01', i));
    const paid: number[] = [];
    const storedDays: number[] = [];
    const expectedDays = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 8, 9, 10, 11, 12, 13, 14];
    let balance = 0;
    for (let i = 0; i < days.length; i++) {
      const day = days[i];
      const prevStored = i === 0 ? 0 : expectedDays[i - 1];
      const nextDay = i === 0 ? 1 : nextStreakDay(prevStored);
      const before = dailyHubView(store.current.dailyHub, day);
      expect(before.sparks.claimed).toBe(false);
      expect(before.sparks.streak).toBe(prevStored);
      expect(before.sparks.day).toBe(nextDay);
      expect(before.sparks.amount).toBe(sparksForStreakDay(nextDay));
      const out = store.dailyClaim('sparks', day, 1, 1000 + i);
      expect(out.ok).toBe(true);
      paid.push(out.sparks);
      balance += out.sparks;
      // Different-day claims: day 1 earns ach_daily_1 (20), day 7 earns ach_daily_7 (30)
      // and wave-3 ach_streak7 (40, stored streak counter reaches 7).
      if (i === 0) balance += 20;
      if (i === 6) balance += 30 + 40;
      expect(store.current.sparks).toBe(balance);
      expect(out.streak).toBe(expectedDays[i]);
      storedDays.push(store.current.dailyHub.streak);
      const after = dailyHubView(store.current.dailyHub, day);
      expect(after.sparks.claimed).toBe(true);
      expect(after.sparks.streak).toBe(expectedDays[i]);
      expect(after.sparks.amount).toBe(out.sparks);
    }
    expect(paid).toEqual([10, 20, 30, 40, 50, 60, 80, ...Array(14).fill(20)]);
    expect(storedDays).toEqual(expectedDays);
    // 570 streak SPARKS plus ach_daily_1 (20), ach_daily_7 (30) and wave-3 ach_streak7 (40) badge SPARKS.
    expect(balance).toBe(660);
    expect(store.current.dailyHub.streak).toBe(14);
    expect(store.current.dailyHub.lastStreakDate).toBe(days[days.length - 1]);
  });

  it('a gap of 3+ days resets the streak without using the save', () => {
    const store = new SaveStore();
    expect(store.dailyClaim('sparks', '2026-12-01', 1, 1000).sparks).toBe(10);
    expect(store.dailyClaim('sparks', '2026-12-02', 1, 1001).sparks).toBe(20);
    expect(store.current.dailyHub.streak).toBe(2);
    // 2026-12-03 and 2026-12-04 are missed: gap 3 resets and does not consume the save.
    const rolled = store.dailyRollover('2026-12-05', 1002);
    expect(rolled).toEqual({ changed: true, reset: true, graceApplied: false });
    expect(store.current.dailyHub.streak).toBe(0);
    expect(store.current.dailyHub.saveWeek).toBe('');
    expect(store.current.dailyHub.graceUsed).toBe(false);
    const view = dailyHubView(store.current.dailyHub, '2026-12-05');
    expect(view.sparks).toEqual({ claimed: false, streak: 0, day: 1, amount: 10 });
    const back = store.dailyClaim('sparks', '2026-12-05', 1, 1003);
    expect(back.ok).toBe(true);
    expect(back.sparks).toBe(10);
    expect(back.streak).toBe(1);
    expect(store.current.dailyHub.streak).toBe(1);
    expect(store.current.dailyHub.lastStreakDate).toBe('2026-12-05');
    const nextDay = dailyHubView(store.current.dailyHub, '2026-12-06');
    expect(nextDay.sparks).toEqual({ claimed: false, streak: 1, day: 2, amount: 20 });
  });

  it('DEV SPARKS cheat does not touch streak flags, claims or activity', () => {
    const store = new SaveStore();
    store.dailyClaim('sparks', DAY1, 1, 1000);
    const hubBefore = JSON.parse(JSON.stringify(store.current.dailyHub)) as DailyHubState;
    const res = applyCheatCode('SPARKS50000');
    expect(res.ok).toBe(true);
    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBeGreaterThanOrEqual(50000);
    expect(reloaded.current.dailyHub).toEqual(hubBefore);
    // The cheat after a claim never turns a new day into a claimed day or extends the streak.
    const nextView = dailyHubView(reloaded.current.dailyHub, '2026-12-16');
    expect(nextView.sparks).toEqual({ claimed: false, streak: 1, day: 2, amount: 20 });
    // And a cheat on a fresh save leaves the streak at 0.
    storage.clear();
    const fresh = new SaveStore();
    expect(applyCheatCode('SPARKS100000').ok).toBe(true);
    const after = new SaveStore();
    expect(after.current.sparks).toBe(100000);
    expect(after.current.dailyHub).toEqual(emptyDailyHub());
  });
});

describe('day change', () => {
  it('resets the list on a new day before the next claim', () => {
    const store = new SaveStore();
    store.dailyMark('level', DAY1);
    store.dailyMark('crate', DAY1);
    store.dailyMark('quick', DAY1);
    store.dailyClaim('sparks', DAY1, 1, 1000);
    store.dailyClaim('challenge', DAY1, 1, 1001);
    store.dailyClaim('quest_level', DAY1, 1, 1002);
    store.dailyClaim('quest_crate', DAY1, 1, 1003);
    store.dailyClaim('quest_quick', DAY1, 1, 1004);
    store.dailyClaim('quest_bonus', DAY1, 1, 1005);
    const today = dailyHubView(store.current.dailyHub, DAY1);
    expect(today.sparks.claimed).toBe(true);
    expect(today.challenge.claimed).toBe(true);
    expect(today.bonus.claimed).toBe(true);
    expect(today.quests).toMatchObject({ level: true, crate: true, quick: true, levelClaimed: true, crateClaimed: true, quickClaimed: true });

    // The screen stays open past 00:00 UTC+8: the same stored hub now reads as a fresh list.
    const next = '2026-12-16';
    const tomorrow = dailyHubView(store.current.dailyHub, next);
    expect(tomorrow.date).toBe(next);
    expect(tomorrow.sparks).toEqual({ claimed: false, streak: 1, day: 2, amount: 20 });
    expect(tomorrow.challenge).toEqual({ cleared: false, claimed: false });
    expect(tomorrow.freeBox.claimed).toBe(false);
    expect(tomorrow.quests).toEqual({
      level: false,
      crate: false,
      quick: false,
      levelClaimed: false,
      crateClaimed: false,
      quickClaimed: false,
    });
    expect(tomorrow.bonus).toEqual({ unlocked: false, claimed: false });
    // Quest and challenge claims need new proof on the new day.
    expect(store.dailyClaim('quest_level', next, 1, 2000).reason).toBe('not_ready');
    expect(store.dailyClaim('challenge', next, 1, 2001).reason).toBe('not_ready');
    expect(store.dailyClaim('quest_bonus', next, 1, 2002).reason).toBe('not_ready');
    // Free box and SPARKS can be claimed once on the new day.
    const fb = store.dailyClaim('free_box', next, 5, 2003);
    expect(fb.ok).toBe(true);
    expect(store.dailyClaim('free_box', next, 5, 2004).ok).toBe(false);
    const sp = store.dailyClaim('sparks', next, 1, 2005);
    expect(sp.ok).toBe(true);
    expect(sp.sparks).toBe(20);
    expect(hasHubClaim(store.current.dailyHub, 'sparks', DAY1)).toBe(true);
    expect(hasHubClaim(store.current.dailyHub, 'sparks', next)).toBe(true);
  });
});

describe('free box', () => {
  it('gives 1 crate skin per day, records the claim, and never pays twice', () => {
    const store = new SaveStore();
    const before = store.current.sparks;
    const ownedBefore = store.current.owned.slice();
    const crate = freeBoxCrateFor(DAY1);
    const out = store.dailyClaim('free_box', DAY1, 42, 1000);
    expect(out.ok).toBe(true);
    expect(out.freeBox).toBeDefined();
    expect(out.freeBox?.crate).toBe(crate);
    expect(out.freeBox?.skinId).toBeDefined();
    expect(out.sparks).toBe(0);
    const claim = store.current.dailyHub.claims.find((c) => c.id === 'free_box');
    expect(claim).toMatchObject({ id: 'free_box', date: DAY1, at: 1000, skin: out.freeBox?.skinId, refund: 0 });
    expect(store.current.sparks).toBe(before + 20); // free box adds 0; first Daily claim pays ach_daily_1 +20
    expect(store.current.owned.length).toBe(ownedBefore.length + 1);
    expect(store.current.owned).toContain(out.freeBox?.skinId);
    // The free box counts as opening a crate for the crate quest.
    expect(store.current.dailyHub.activity.crate).toBe(DAY1);
    const view = dailyHubView(store.current.dailyHub, DAY1);
    expect(view.freeBox.claimed).toBe(true);
    expect(view.freeBox.skinId).toBe(out.freeBox?.skinId);
    expect(view.freeBox.crateName).toBe(getCrate(crate).name);

    const again = store.dailyClaim('free_box', DAY1, 43, 1001);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('already');
    expect(store.current.owned.length).toBe(ownedBefore.length + 1);
    expect(store.current.sparks).toBe(before + 20);
  });

  it('pays the existing duplicate refund when every skin in today\'s crate is owned', () => {
    const store = new SaveStore();
    const crate = freeBoxCrateFor(DAY1);
    const ids = crateSkins(crate).map((skin) => skin.id);
    store.mergeWrite({ owned: ids });
    const before = store.current.sparks;
    const out = store.dailyClaim('free_box', DAY1, 99, 1000);
    expect(out.ok).toBe(true);
    expect(out.freeBox?.duplicate).toBe(true);
    const tier = out.freeBox?.tier as keyof typeof DUPLICATE_REFUND;
    const refund = DUPLICATE_REFUND[tier];
    expect(out.sparks).toBe(refund);
    expect(out.freeBox?.refund).toBe(refund);
    expect(store.current.sparks).toBe(before + refund + 20); // plus First Daily badge
    expect(store.current.owned.slice().sort()).toEqual(['ship-starhopper', ...ids].filter((v, i, a) => a.indexOf(v) === i).sort());
    const claim = store.current.dailyHub.claims.find((c) => c.id === 'free_box');
    expect(claim?.refund).toBe(refund);
    const view = dailyHubView(store.current.dailyHub, DAY1);
    expect(view.freeBox.refund).toBe(refund);
    expect(getSkin(view.freeBox.skinId ?? '').name.length).toBeGreaterThan(0);
  });
});

describe('daily challenge and quests', () => {
  it('pays the challenge 100 SPARKS once after a level clear', () => {
    const store = new SaveStore();
    expect(store.dailyClaim('challenge', DAY1, 1, 1000)).toMatchObject({ ok: false, reason: 'not_ready', sparks: 0 });
    expect(store.current.sparks).toBe(0);
    expect(store.dailyMark('level', DAY1)).toBe(true);
    expect(store.dailyMark('level', DAY1)).toBe(false);
    expect(dailyHubView(store.current.dailyHub, DAY1).challenge).toEqual({ cleared: true, claimed: false });
    const out = store.dailyClaim('challenge', DAY1, 1, 1001);
    expect(out.ok).toBe(true);
    expect(out.sparks).toBe(100);
    expect(store.current.sparks).toBe(120); // 100 plus First Daily badge
    expect(store.dailyClaim('challenge', DAY1, 1, 1002)).toMatchObject({ ok: false, reason: 'already', sparks: 0 });
    expect(store.current.sparks).toBe(120);
    expect(dailyHubView(store.current.dailyHub, DAY1).challenge).toEqual({ cleared: true, claimed: true });
  });

  it('pays the three quests and the 150 bonus only after each task and each claim', () => {
    const store = new SaveStore();
    const D = '2026-12-20';
    const view0 = dailyHubView(store.current.dailyHub, D);
    expect(view0.quests.level).toBe(false);
    expect(view0.bonus).toEqual({ unlocked: false, claimed: false });
    for (const id of ['quest_level', 'quest_crate', 'quest_quick', 'quest_bonus'] as DailyHubClaimId[]) {
      expect(store.dailyClaim(id, D, 1, 1000)).toMatchObject({ ok: false, reason: 'not_ready', sparks: 0 });
    }
    expect(store.current.sparks).toBe(0);

    // Quest 1: clear a level → claim 20.
    store.dailyMark('level', D);
    const q1 = store.dailyClaim('quest_level', D, 1, 1100);
    expect(q1).toMatchObject({ ok: true, sparks: 20 });
    expect(store.dailyClaim('quest_level', D, 1, 1101)).toMatchObject({ ok: false, reason: 'already' });
    // Bonus is still locked with only 1 of 3 quests claimed.
    expect(dailyHubView(store.current.dailyHub, D).bonus.unlocked).toBe(false);
    expect(store.dailyClaim('quest_bonus', D, 1, 1102).reason).toBe('not_ready');

    // Quest 2: the free box counts as opening a crate → claim 35.
    const fb = store.dailyClaim('free_box', D, 3, 1200);
    expect(fb.ok).toBe(true);
    expect(dailyHubView(store.current.dailyHub, D).quests.crate).toBe(true);
    const q2 = store.dailyClaim('quest_crate', D, 1, 1201);
    expect(q2).toMatchObject({ ok: true, sparks: 35 });
    expect(store.dailyClaim('quest_crate', D, 1, 1202)).toMatchObject({ ok: false, reason: 'already' });
    expect(dailyHubView(store.current.dailyHub, D).bonus.unlocked).toBe(false);

    // Quest 3: play a Quick Match → claim 55.
    expect(store.dailyMark('quick', D)).toBe(true);
    const q3 = store.dailyClaim('quest_quick', D, 1, 1300);
    expect(q3).toMatchObject({ ok: true, sparks: 55 });
    expect(store.dailyClaim('quest_quick', D, 1, 1301)).toMatchObject({ ok: false, reason: 'already' });

    // All three claimed → 150 bonus unlocked, paid once.
    expect(dailyHubView(store.current.dailyHub, D).bonus).toEqual({ unlocked: true, claimed: false });
    const bonus = store.dailyClaim('quest_bonus', D, 1, 1400);
    expect(bonus).toMatchObject({ ok: true, sparks: 150 });
    expect(store.dailyClaim('quest_bonus', D, 1, 1401)).toMatchObject({ ok: false, reason: 'already' });
    expect(dailyHubView(store.current.dailyHub, D).bonus).toEqual({ unlocked: true, claimed: true });

    // 20 + 35 + 55 + 150 plus the duplicate-free free box (0 SPARKS unless duplicate),
    // plus First Daily (20) and wave-3 Full Day (30: all 3 quests claimed on one day).
    const refund = fb.freeBox?.duplicate ? fb.sparks : 0;
    expect(store.current.sparks).toBe(20 + 35 + 55 + 150 + refund + 20 + 30);

    // Every claim has a clear id, its UTC+8 date key and a timestamp.
    const ids = store.current.dailyHub.claims.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const claim of store.current.dailyHub.claims) {
      expect(claim.date).toBe(D);
      expect(claim.at).toBeGreaterThanOrEqual(1000);
    }
  });

  it('a paid crate open marks the crate quest too (store level)', () => {
    const store = new SaveStore();
    expect(store.dailyMark('crate', DAY1)).toBe(true);
    expect(store.dailyClaim('quest_crate', DAY1, 1, 1000).sparks).toBe(35);
  });

  it('counts Daily Hub SPARKS toward lifetime earned total and unlocks sparks_10k', () => {
    const store = new SaveStore();
    const base = defaultSave();
    store.mergeWrite({ sparks: 9_900, stats: { ...base.stats, sparksEarned: 9_900 }, badgeMigration: 1 });
    store.syncBadges(null, DAY1, 999);
    expect(store.current.stats.sparksEarned).toBe(9_900);
    expect(store.current.badges.map((b) => b.id)).not.toContain('sparks_10k');

    // Daily challenge pays 100 SPARKS: crosses 10,000 lifetime earned and awards the badge.
    store.dailyMark('level', DAY1);
    const challenge = store.dailyClaim('challenge', DAY1, 1, 1000);
    expect(challenge).toMatchObject({ ok: true, sparks: DAILY_REWARD.challenge });
    expect(store.current.stats.sparksEarned).toBe(10_000);
    expect(store.current.sparks).toBe(10_020); // plus First Daily badge
    expect(badgeProgress('sparks_10k', store.current, null)).toEqual({ value: 10_000, target: 10_000 });
    expect(challenge.newly).toContain('sparks_10k');
    expect(store.current.badges.map((b) => b.id)).toContain('sparks_10k');

    // Daily streak SPARKS and quest SPARKS also add to the lifetime earned total.
    const streak = store.dailyClaim('sparks', DAY1, 1, 1002);
    expect(streak).toMatchObject({ ok: true, sparks: DAILY_REWARD.sparksDay1to2 });
    store.dailyMark('crate', DAY1);
    const quest = store.dailyClaim('quest_crate', DAY1, 1, 1003);
    expect(quest).toMatchObject({ ok: true, sparks: DAILY_REWARD.questCrate });
    expect(store.current.stats.sparksEarned).toBe(10_000 + streak.sparks + quest.sparks);
    expect(store.current.sparks).toBe(store.current.stats.sparksEarned + 20);
  });

  it('does not count a duplicate free-box refund as lifetime earned SPARKS', () => {
    const store = new SaveStore();
    store.mergeWrite({ owned: ALL_SKINS.map((s) => s.id) });
    const before = store.current.stats.sparksEarned;
    const freeBox = store.dailyClaim('free_box', DAY1, 42, 1000);
    expect(freeBox.ok).toBe(true);
    expect(freeBox.freeBox?.duplicate).toBe(true);
    expect(freeBox.sparks).toBeGreaterThan(0);
    // Daily claim pays First Daily (+20), the all-skins wave-2 collection badges (+250)
    // and the wave-3 skin badges (+40 +60; no wave-3 badge for 100 skins because wave-2 owns that rule).
    expect(store.current.sparks).toBe(freeBox.sparks + 20 + 250 + 40 + 60);
    expect(store.current.stats.sparksEarned).toBe(before);
  });
});

describe('merge, compare and reset', () => {
  it('merges claims as a union with earliest timestamp and keeps the newest streak', () => {
    const a: DailyHubState = {
      claims: [
        { id: 'sparks', date: '2026-12-14', at: 200 },
        { id: 'free_box', date: '2026-12-14', at: 300, skin: 'ship-void-star', refund: 0 },
      ],
      streak: 2,
      lastStreakDate: '2026-12-14',
      activity: { level: '2026-12-14', crate: '2026-12-14', quick: '' },
      date: '2026-12-14',
      saveWeek: '',
      graceUsed: false,
    };
    const b: DailyHubState = {
      claims: [
        { id: 'sparks', date: '2026-12-14', at: 150 },
        { id: 'sparks', date: '2026-12-15', at: 400 },
      ],
      streak: 3,
      lastStreakDate: '2026-12-15',
      activity: { level: '2026-12-15', crate: '', quick: '2026-12-12' },
      date: '2026-12-15',
      saveWeek: '',
      graceUsed: false,
    };
    const merged = mergeDailyHub(a, b);
    expect(merged.claims).toEqual([
      { id: 'free_box', date: '2026-12-14', at: 300, skin: 'ship-void-star', refund: 0 },
      { id: 'sparks', date: '2026-12-14', at: 150 },
      { id: 'sparks', date: '2026-12-15', at: 400 },
    ]);
    expect(merged.streak).toBe(3);
    expect(merged.lastStreakDate).toBe('2026-12-15');
    expect(merged.date).toBe('2026-12-15');
    expect(merged.activity).toEqual({ level: '2026-12-15', crate: '2026-12-14', quick: '2026-12-12' });
    expect(sameDailyHub(merged, a)).toBe(false);
    expect(sameDailyHub(a, a)).toBe(true);
    expect(mergeDailyHub(emptyDailyHub(), b)).toEqual(b);
  });

  it('markDailyActivity rejects a bad date and does not mutate on failure', () => {
    const s = defaultSave();
    expect(markDailyActivity(s, 'level', 'nope')).toBe(false);
    expect(s.dailyHub.activity.level).toBe('');
    expect(markDailyActivity(s, 'quick', DAY1)).toBe(true);
    expect(s.dailyHub.activity.quick).toBe(DAY1);
  });

  it('reset clears claims and streak; KEEP keeps SPARKS', () => {
    const store = new SaveStore();
    store.dailyMark('level', DAY1);
    store.dailyClaim('sparks', DAY1, 1, 1000);
    store.dailyClaim('challenge', DAY1, 1, 1001);
    expect(store.current.sparks).toBe(130); // plus First Daily badge
    const kept = store.resetProgress(false);
    expect(kept.sparks).toBe(130);
    expect(kept.dailyHub).toEqual(emptyDailyHub());
    const full = store.resetProgress(true);
    expect(full.sparks).toBe(0);
    expect(full.dailyHub).toEqual(emptyDailyHub());
  });
});

describe('backup code', () => {
  it('includes Daily Hub claims, streak and activity', () => {
    const store = new SaveStore();
    store.dailyMark('level', DAY1);
    store.dailyClaim('sparks', DAY1, 1, 1000);
    store.dailyClaim('free_box', DAY1, 8, 1001);
    store.dailyClaim('challenge', DAY1, 1, 1002);
    const original = store.current;
    const code = encodeSaveCode();
    storage.clear();
    const res = importSaveCode(code);
    expect(res.ok).toBe(true);
    const restored = stored();
    expect(sameDailyHub(restored.dailyHub, original.dailyHub)).toBe(true);
    expect(restored.sparks).toBe(original.sparks);
    expect(sameSave(restored, original)).toBe(true);
    const reloaded = new SaveStore();
    expect(sameDailyHub(reloaded.current.dailyHub, original.dailyHub)).toBe(true);
    expect(reloaded.dailyClaim('sparks', DAY1, 1, 3000).ok).toBe(false);
  });
});

describe('claimDailyHub guard', () => {
  it('leaves the save untouched when a precondition fails', () => {
    const store = new SaveStore();
    const before = JSON.parse(JSON.stringify(store.current)) as SaveState;
    const out = store.dailyClaim('quest_quick', DAY1, 1, 1000);
    expect(out.ok).toBe(false);
    expect(store.current).toEqual(before);
    // Direct pure call on a copy also returns not_ready without mutating.
    const copy = defaultSave();
    const raw = claimDailyHub(copy, 'quest_bonus', DAY1, 100, 1);
    expect(raw).toMatchObject({ ok: false, reason: 'not_ready' });
    expect(copy.dailyHub).toEqual(emptyDailyHub());
    expect(copy.sparks).toBe(0);
  });
});
