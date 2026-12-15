import { beforeEach, describe, expect, it } from 'vitest';
import {
  REVIVE,
  ReviveGate,
  createReviveRun,
  requestRevive,
  reviveStatus,
  tickRevive,
} from '../src/game/revive';
import { SaveStore } from '../src/game/save';

describe('revive economy and gate', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps the design numbers: 250 SPARKS, 3 second countdown, once per run', () => {
    expect(REVIVE.cost).toBe(250);
    expect(REVIVE.countdownMs).toBe(3000);
    expect(REVIVE.countdownSeconds).toBe(3);
    expect(REVIVE.maxPerRun).toBe(1);
  });

  it('enables revive with enough SPARKS and shows no blocking reason', () => {
    const status = reviveStatus(createReviveRun(), 500);
    expect(status.enabled).toBe(true);
    expect(status.reason).toBe('');
    expect(status.reasonCode).toBeNull();
    expect(status.label).toContain('250');
    expect(status.balance).toBe(500);
    expect(status.countdownSeconds).toBe(0);

    const exact = reviveStatus(createReviveRun(), 250);
    expect(exact.enabled).toBe(true);
  });

  it('revives successfully, spends once and saves the new balance', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 600 });
    const gate = new ReviveGate();
    let spendCalls = 0;

    const result = gate.request(save.current.sparks, (cost) => {
      spendCalls++;
      return save.spendSparks(cost);
    });

    expect(result.ok).toBe(true);
    expect(result.state.used).toBe(1);
    expect(result.state.countdownMs).toBe(3000);
    expect(spendCalls).toBe(1);
    expect(save.current.sparks).toBe(350);
    expect(gate.status(save.current.sparks).enabled).toBe(false);
    expect(gate.status(save.current.sparks).reasonCode).toBe('countdown');
    expect(gate.status(save.current.sparks).countdownSeconds).toBe(3);

    // Save after revive: a reload sees the 250 SPARKS spend, not the old balance.
    const reloaded = new SaveStore().readStored();
    expect(reloaded.sparks).toBe(350);
    expect(new SaveStore().current.sparks).toBe(350);
  });

  it('disables the button with a clear reason when SPARKS are below 250', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 249 });
    const gate = new ReviveGate();
    const status = gate.status(save.current.sparks);

    expect(status.enabled).toBe(false);
    expect(status.reasonCode).toBe('not-enough-sparks');
    expect(status.reason).toMatch(/250/);
    expect(status.reason).toMatch(/249/);
    expect(status.reason.toLowerCase()).toContain('need');

    let spendCalls = 0;
    const result = gate.request(save.current.sparks, (cost) => {
      spendCalls++;
      return save.spendSparks(cost);
    });
    expect(result.ok).toBe(false);
    expect(result.reasonCode).toBe('not-enough-sparks');
    expect(spendCalls).toBe(0);
    expect(gate.state.used).toBe(0);
    expect(gate.state.countdownMs).toBe(0);
    expect(save.current.sparks).toBe(249);
    expect(new SaveStore().readStored().sparks).toBe(249);
  });

  it('blocks a double tap and never spends SPARKS twice', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 600 });
    const gate = new ReviveGate();
    let spendCalls = 0;
    const spend = (cost: number): boolean => {
      spendCalls++;
      return save.spendSparks(cost);
    };

    const first = gate.request(600, spend);
    const second = gate.request(600, spend);
    const third = gate.request(600, spend);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    expect(third.ok).toBe(false);
    expect(second.reasonCode).toBe('countdown');
    expect(spendCalls).toBe(1);
    expect(gate.state.used).toBe(1);
    expect(save.current.sparks).toBe(350);
    expect(new SaveStore().readStored().sparks).toBe(350);
  });

  it('refuses a second revive in the same run even with enough SPARKS', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 1000 });
    const gate = new ReviveGate();
    let spendCalls = 0;
    const spend = (cost: number): boolean => {
      spendCalls++;
      return save.spendSparks(cost);
    };

    expect(gate.request(save.current.sparks, spend).ok).toBe(true);
    expect(save.current.sparks).toBe(750);
    let state = gate.tick(1000);
    expect(state.countdownMs).toBe(2000);
    expect(gate.status(save.current.sparks).countdownSeconds).toBe(2);
    state = gate.tick(1000);
    expect(state.countdownMs).toBe(1000);
    state = gate.tick(1000);
    expect(state.countdownMs).toBe(0);
    expect(gate.status(save.current.sparks).reasonCode).toBe('already-used');
    expect(gate.status(save.current.sparks).reason).toMatch(/already used/i);

    const second = gate.request(save.current.sparks, spend);
    expect(second.ok).toBe(false);
    expect(second.reasonCode).toBe('already-used');
    expect(spendCalls).toBe(1);
    expect(save.current.sparks).toBe(750);
    expect(new SaveStore().readStored().sparks).toBe(750);
  });

  it('does not consume the revive when the atomic spend fails', () => {
    const state = createReviveRun();
    let spendCalls = 0;
    const result = requestRevive(state, 500, () => {
      spendCalls++;
      return false;
    });
    expect(result.ok).toBe(false);
    expect(result.reasonCode).toBe('spend-failed');
    expect(spendCalls).toBe(1);
    expect(result.state.used).toBe(0);
    expect(result.state.countdownMs).toBe(0);
  });

  it('keeps the countdown bounded and ignores bad deltas', () => {
    const started = requestRevive(createReviveRun(), 500, () => true).state;
    expect(tickRevive(started, -50)).toBe(started);
    expect(tickRevive(started, Number.NaN)).toBe(started);
    expect(tickRevive(started, Number.POSITIVE_INFINITY)).toBe(started);
    let state = tickRevive(started, 5000);
    expect(state.countdownMs).toBe(0);
    state = tickRevive(state, 1000);
    expect(state.countdownMs).toBe(0);
  });

  it('starts a fresh run with a new revive allowance', () => {
    const gate = new ReviveGate();
    expect(gate.request(500, () => true).ok).toBe(true);
    expect(gate.status(500).enabled).toBe(false);
    gate.reset();
    expect(gate.state.used).toBe(0);
    expect(gate.state.countdownMs).toBe(0);
    expect(gate.status(500).enabled).toBe(true);
  });
});

describe('revive save flow', () => {
  beforeEach(() => window.localStorage.clear());

  it('pays only the extra sparks when a revived run ends later', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 300, best: 0 });
    const first = save.commitRun(1000, 2, '2026-12-15');
    // 55 score + 6 smash + 10 record + 5 daily = 76; balance 376.
    expect(first.sparks).toBe(76);
    expect(save.current.sparks).toBe(376);

    const gate = new ReviveGate();
    const revived = gate.request(save.current.sparks, (cost) => save.spendSparks(cost));
    expect(revived.ok).toBe(true);
    expect(save.current.sparks).toBe(126);
    expect(new SaveStore().readStored().sparks).toBe(126);

    const final = save.commitRevivedRun(first, 5000, 4, '2026-12-15');
    // Capped at 150 total for the run; 76 was paid at the first death, so +74.
    expect(final.score).toBe(5000);
    expect(final.best).toBe(5000);
    expect(final.sparks).toBe(150);
    expect(final.breakdown.best).toBe(10);
    expect(final.breakdown.daily).toBe(5);
    expect(save.current.sparks).toBe(200);
    expect(new SaveStore().readStored().sparks).toBe(200);
    expect(new SaveStore().readStored().best).toBe(5000);
  });

  it('pays daily and sparks on a revived run that was below 100 at first death', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 250, best: 0 });
    const first = save.commitRun(50, 0, '2026-12-16');
    expect(first.sparks).toBe(0);
    expect(save.current.sparks).toBe(250);

    const gate = new ReviveGate();
    expect(gate.request(save.current.sparks, (cost) => save.spendSparks(cost)).ok).toBe(true);
    expect(save.current.sparks).toBe(0);

    const final = save.commitRevivedRun(first, 500, 0, '2026-12-16');
    // 27 score + 10 record + 5 daily = 42, all paid now.
    expect(final.sparks).toBe(42);
    expect(final.breakdown.daily).toBe(5);
    expect(save.current.sparks).toBe(42);
    expect(save.current.daily).toContain('2026-12-16');
    expect(new SaveStore().readStored().sparks).toBe(42);
  });
});
