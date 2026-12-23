import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STRINGS, t } from '../src/game/strings';
import {
  WEEKLY_GOAL_GOALS,
  WEEKLY_GOAL_IDS,
  WEEKLY_GOAL_REWARD,
  WEEKLY_GOAL_STORAGE_KEYS,
  claimWeeklyGoal,
  claimWeeklyGoalAndPay,
  isWeeklyGoalWeekKey,
  peekWeeklyGoal,
  recordWeeklyBoss,
  recordWeeklyQuestDay,
  recordWeeklyRun,
  syncWeeklyGoal,
  weeklyGoalWeekKey,
} from '../src/game/weeklyGoal';

const W0 = '2026-12-07';
const W1 = '2026-12-14';
const W2 = '2026-12-21';
const W3 = '2026-12-28';

function seed(week: string | null, prog: Partial<Record<'runs' | 'boss' | 'qdays', number>> | null = null, claim: string | null = null): void {
  if (week === null) window.localStorage.removeItem(WEEKLY_GOAL_STORAGE_KEYS.week);
  else window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.week, week);
  if (prog === null) {
    window.localStorage.removeItem(WEEKLY_GOAL_STORAGE_KEYS.prog);
  } else {
    window.localStorage.setItem(
      WEEKLY_GOAL_STORAGE_KEYS.prog,
      JSON.stringify({ runs: prog.runs ?? 0, boss: prog.boss ?? 0, qdays: prog.qdays ?? 0 }),
    );
  }
  if (claim === null) window.localStorage.removeItem(WEEKLY_GOAL_STORAGE_KEYS.claim);
  else window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.claim, claim);
}

function storedProg(): { runs: number; boss: number; qdays: number } {
  return JSON.parse(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.prog) ?? '{}');
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('weekly goal week key and clock guard', () => {
  it('uses the UTC+8 Monday 00:00 week boundary, same as the weekly board', () => {
    // Sunday 23:59 UTC+8 is still the prior week; Monday 00:00 UTC+8 is the new week.
    expect(weeklyGoalWeekKey(Date.UTC(2026, 11, 13, 15, 59, 59))).toBe(W0);
    expect(weeklyGoalWeekKey(Date.UTC(2026, 11, 13, 16, 0, 0))).toBe(W1);
    expect(weeklyGoalWeekKey(Date.UTC(2026, 11, 14, 15, 59, 59))).toBe(W1);
    expect(weeklyGoalWeekKey(Date.UTC(2026, 11, 14, 16, 0, 0))).toBe(W1);
    expect(weeklyGoalWeekKey(Date.UTC(2026, 11, 20, 15, 59, 59))).toBe(W1);
    expect(weeklyGoalWeekKey(Date.UTC(2026, 11, 20, 16, 0, 0))).toBe(W2);
    expect(weeklyGoalWeekKey(Date.UTC(2026, 11, 17, 10, 0, 0))).toBe(W1);
    expect(isWeeklyGoalWeekKey(W1)).toBe(true);
    expect(isWeeklyGoalWeekKey(W2)).toBe(true);
    expect(isWeeklyGoalWeekKey('2026-12-15')).toBe(false);
    expect(isWeeklyGoalWeekKey('not-a-date')).toBe(false);
    expect(isWeeklyGoalWeekKey('')).toBe(false);
  });

  it('does not write or pay when peeking; a fresh sync writes the week and zero progress only', () => {
    const peek = peekWeeklyGoal(W1);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week)).toBeNull();
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.prog)).toBeNull();
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBeNull();
    expect(peek.week).toBe(W1);
    expect(peek.rows.map((row) => row.progressLabel)).toEqual(['0/3', '0/1', '0/3']);
    expect(peek.complete).toBe(false);
    expect(peek.claimable).toBe(false);
    expect(peek.reward).toBe(WEEKLY_GOAL_REWARD);

    const synced = syncWeeklyGoal(W1);
    expect(synced.reset).toBe(false);
    expect(synced.clockBack).toBe(false);
    expect(synced.state).toEqual({ week: W1, prog: { runs: 0, boss: 0, qdays: 0 }, claim: '' });
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week)).toBe(W1);
    expect(storedProg()).toEqual({ runs: 0, boss: 0, qdays: 0 });
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBeNull();
    expect(synced.changed).toBe(true);
  });

  it('on a forward week change sets the new key, resets progress to 0, keeps nd.wgclaim and pays nothing automatically', () => {
    seed(W1, { runs: 3, boss: 1, qdays: 3 }, W1);
    const synced = syncWeeklyGoal(W2);
    expect(synced.reset).toBe(true);
    expect(synced.state.week).toBe(W2);
    expect(synced.view.rows.map((row) => row.progress)).toEqual([0, 0, 0]);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week)).toBe(W2);
    expect(storedProg()).toEqual({ runs: 0, boss: 0, qdays: 0 });
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W1);

    // A forward jump over a missed week never pays the skipped week or auto-pays.
    seed(W1, { runs: 3, boss: 1, qdays: 3 }, null);
    const jumped = syncWeeklyGoal(W3);
    expect(jumped.state.week).toBe(W3);
    expect(storedProg()).toEqual({ runs: 0, boss: 0, qdays: 0 });
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBeNull();
    const out = claimWeeklyGoal(W3);
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('not_ready');
    expect(out.reward).toBe(0);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBeNull();
  });

  it('keeps the stored week and progress when the device clock moves back, and refuses claims', () => {
    seed(W2, { runs: 3, boss: 1, qdays: 3 }, W1);
    const beforeWeek = localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week);
    const beforeProg = localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.prog);
    const beforeClaim = localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim);

    const back = syncWeeklyGoal(W1);
    expect(back.clockBack).toBe(true);
    expect(back.reset).toBe(false);
    expect(back.state.week).toBe(W2);
    expect(back.state.prog).toEqual({ runs: 3, boss: 1, qdays: 3 });
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week)).toBe(beforeWeek);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.prog)).toBe(beforeProg);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(beforeClaim);

    const view = peekWeeklyGoal(W1);
    expect(view.week).toBe(W2);
    expect(view.clockBack).toBe(true);
    expect(view.complete).toBe(true);
    expect(view.claimable).toBe(false);

    const out = claimWeeklyGoal(W1);
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('clock_back');
    expect(out.reward).toBe(0);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week)).toBe(W2);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.prog)).toBe(beforeProg);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(beforeClaim);
  });

  it('still records progress against the stored week while the clock is behind, with no reset', () => {
    seed(W2, { runs: 1, boss: 0, qdays: 2 }, W1);
    const res = recordWeeklyRun(W1);
    expect(res.clockBack).toBe(true);
    expect(res.reset).toBe(false);
    expect(res.state.week).toBe(W2);
    expect(res.state.prog).toEqual({ runs: 2, boss: 0, qdays: 2 });
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week)).toBe(W2);
    expect(storedProg()).toEqual({ runs: 2, boss: 0, qdays: 2 });
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W1);
    expect(claimWeeklyGoal(W1).reason).toBe('clock_back');
  });

  it('sanitizes broken or inflated stored progress without adding fake progress', () => {
    window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.week, W1);
    window.localStorage.setItem(
      WEEKLY_GOAL_STORAGE_KEYS.prog,
      JSON.stringify({ runs: 99, boss: -4, qdays: 'oops' }),
    );
    const view = peekWeeklyGoal(W1);
    expect(view.rows.map((row) => row.progress)).toEqual([3, 0, 0]);
    expect(view.complete).toBe(false);

    window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.prog, '{bad json');
    expect(peekWeeklyGoal(W1).rows.map((row) => row.progress)).toEqual([0, 0, 0]);

    window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.week, '2026-12-15');
    const reset = syncWeeklyGoal(W1);
    expect(reset.state.week).toBe(W1);
    expect(reset.state.prog).toEqual({ runs: 0, boss: 0, qdays: 0 });
  });
});

describe('weekly goal progress and pay once', () => {
  it('caps each real goal at its target and stores only {runs,boss,qdays}', () => {
    for (let i = 0; i < 4; i++) recordWeeklyRun(W1);
    for (let i = 0; i < 2; i++) recordWeeklyBoss(W1);
    for (let i = 0; i < 4; i++) recordWeeklyQuestDay(W1);
    const raw = JSON.parse(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.prog) ?? '{}');
    expect(raw).toEqual({ runs: 3, boss: 1, qdays: 3 });
    expect(Object.keys(raw)).toEqual(['runs', 'boss', 'qdays']);
    const view = peekWeeklyGoal(W1);
    expect(view.complete).toBe(true);
    expect(view.done).toBe(true);
    expect(view.rows.map((row) => row.done)).toEqual([true, true, true]);
    expect(view.claimable).toBe(true);
  });

  it('pays 30 SPARKS once only when all three goals are complete, with no partial pay', () => {
    seed(W1, { runs: 3, boss: 1, qdays: 2 }, null);
    const partial = claimWeeklyGoal(W1);
    expect(partial.ok).toBe(false);
    expect(partial.reason).toBe('not_ready');
    expect(partial.reward).toBe(0);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBeNull();

    seed(W1, { runs: 2, boss: 0, qdays: 0 }, W0);
    const partial2 = claimWeeklyGoal(W1);
    expect(partial2.ok).toBe(false);
    expect(partial2.reason).toBe('not_ready');
    expect(partial2.reward).toBe(0);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W0);

    seed(W1, { runs: 3, boss: 1, qdays: 3 }, W0);
    const paid = claimWeeklyGoal(W1);
    expect(paid.ok).toBe(true);
    expect(paid.reward).toBe(30);
    expect(WEEKLY_GOAL_REWARD).toBe(30);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W1);
    expect(paid.view.claimed).toBe(true);
    expect(paid.view.claimable).toBe(false);

    const again = claimWeeklyGoal(W1);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('already');
    expect(again.reward).toBe(0);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W1);
  });

  it('writes nd.wgclaim before calling the payout callback, and repeat taps never pay again', () => {
    seed(W1, { runs: 3, boss: 1, qdays: 3 }, null);
    let claimSeenDuringPay: string | null = null;
    let paidTotal = 0;
    let payCalls = 0;
    const outcome = claimWeeklyGoalAndPay(W1, (amount) => {
      payCalls += 1;
      paidTotal += amount;
      claimSeenDuringPay = localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim);
    });
    expect(outcome.ok).toBe(true);
    expect(outcome.reward).toBe(30);
    expect(payCalls).toBe(1);
    expect(paidTotal).toBe(30);
    expect(claimSeenDuringPay).toBe(W1);

    let repeatPaid = 0;
    const repeat = claimWeeklyGoalAndPay(W1, (amount) => {
      repeatPaid += amount;
    });
    expect(repeat.ok).toBe(false);
    expect(repeat.reason).toBe('already');
    expect(repeat.reward).toBe(0);
    expect(repeatPaid).toBe(0);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W1);

    // A future week can be earned and paid once, and keeps the previous receipt until its own claim.
    seed(W2, { runs: 3, boss: 1, qdays: 3 }, W1);
    let nextPaid = 0;
    const next = claimWeeklyGoalAndPay(W2, (amount) => {
      nextPaid += amount;
    });
    expect(next.ok).toBe(true);
    expect(nextPaid).toBe(30);
    expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W2);
    let nextRepeat = 0;
    claimWeeklyGoalAndPay(W2, (amount) => {
      nextRepeat += amount;
    });
    expect(nextRepeat).toBe(0);
  });

  it('does not pay if the claim receipt cannot be written', () => {
    seed(W1, { runs: 3, boss: 1, qdays: 3 }, null);
    const nativeSet = window.localStorage.setItem;
    Object.defineProperty(window.localStorage, 'setItem', {
      configurable: true,
      writable: true,
      value: function (this: Storage, key: string, value: string) {
        if (key === WEEKLY_GOAL_STORAGE_KEYS.claim) throw new Error('blocked');
        return nativeSet.call(this, key, value);
      },
    });
    try {
      let paid = 0;
      const out = claimWeeklyGoalAndPay(W1, (amount) => {
        paid += amount;
      });
      expect(out.ok).toBe(false);
      expect(out.reason).toBe('storage');
      expect(out.reward).toBe(0);
      expect(paid).toBe(0);
      expect(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBeNull();
    } finally {
      Object.defineProperty(window.localStorage, 'setItem', {
        configurable: true,
        writable: true,
        value: nativeSet,
      });
    }
  });
});

describe('weekly goal strings and constant', () => {
  it('keeps the reward in one constant and both locales with the exact brief strings', () => {
    expect(WEEKLY_GOAL_REWARD).toBe(30);
    expect(WEEKLY_GOAL_IDS).toEqual(['runs', 'boss', 'qdays']);
    expect(WEEKLY_GOAL_GOALS).toEqual({ runs: 3, boss: 1, qdays: 3 });
    const expected: Record<string, [string, string]> = {
      'wgoal.title': ['WEEKLY GOALS', '每周目标'],
      'wgoal.week': ['THIS WEEK', '本周'],
      'wgoal.runs': ['PLAY 3 RUNS', '完成 3 局'],
      'wgoal.boss': ['CLEAR 1 BOSS', '击败 1 个首领'],
      'wgoal.qdays': ['3 QUEST DAYS', '完成 3 天任务'],
      'wgoal.claim': ['CLAIM 30 SPARKS', '领取 30 火花'],
      'wgoal.claimed': ['CLAIMED', '已领取'],
      'wgoal.done': ['ALL DONE', '全部完成'],
    };
    for (const [key, [en, zh]] of Object.entries(expected)) {
      expect(STRINGS.en[key], `EN ${key}`).toBe(en);
      expect(STRINGS.zh[key], `zh ${key}`).toBe(zh);
      expect(t(key, 'en')).toBe(en);
      expect(t(key, 'zh')).toBe(zh);
    }
    // The claim text follows the single payout constant, ready to change 30 -> 50.
    expect(STRINGS.en['wgoal.claim']).toContain(String(WEEKLY_GOAL_REWARD));
    expect(STRINGS.zh['wgoal.claim']).toContain(String(WEEKLY_GOAL_REWARD));
  });
});
