import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GameEngine } from '../src/game/engine';
import { SaveStore } from '../src/game/save';
import { TapGuard } from '../src/game/tapGuard';
import {
  canOfferRevive,
  ReviveFlow,
  REVIVE_COST,
  REVIVE_DURATION_MS,
} from '../src/game/revive';
import { t } from '../src/game/strings';

const read = (...parts: string[]): string => readFileSync(path.join(process.cwd(), ...parts), 'utf8');

describe('revive offer', () => {
  it('offers only with 250 SPARKS, never in 1v1, and only a scored gauntlet', () => {
    expect(REVIVE_COST).toBe(250);
    expect(canOfferRevive({ mode: 'infinite', balance: 249, used: false, score: 100, gauntlet: false })).toBe(false);
    expect(canOfferRevive({ mode: 'infinite', balance: 250, used: false, score: 100, gauntlet: false })).toBe(true);
    expect(canOfferRevive({ mode: 'infinite', balance: 1000, used: true, score: 100, gauntlet: false })).toBe(false);
    expect(canOfferRevive({ mode: 'duel', balance: 1000, used: false, score: 100, gauntlet: false })).toBe(false);
    expect(canOfferRevive({ mode: 'quick', balance: 1000, used: false, score: 100, gauntlet: false })).toBe(false);
    expect(canOfferRevive({ mode: 'campaign', balance: 1000, used: false, score: 0, gauntlet: true })).toBe(false);
    expect(canOfferRevive({ mode: 'campaign', balance: 1000, used: false, score: 1, gauntlet: true })).toBe(true);
    expect(canOfferRevive({ mode: 'campaign', balance: 1000, used: false, score: 0, gauntlet: false })).toBe(true);
  });

  it('has EN and Simplified Chinese strings', () => {
    expect(t('revive.title')).toBe('REVIVE');
    expect(t('revive.title', 'zh')).toBe('复活');
    expect(t('revive.cost')).toBe('250 SPARKS to continue');
    expect(t('revive.cost', 'zh')).toBe('继续需要 250 SPARKS');
    expect(t('revive.short')).toBe('Not enough SPARKS');
    expect(t('revive.short', 'zh')).toBe('SPARKS 不足');
    expect(t('revive.reviving')).toBe('Reviving...');
    expect(t('revive.reviving', 'zh')).toBe('正在复活...');
  });
});

describe('revive charge, countdown and refunds', () => {
  beforeEach(() => window.localStorage.clear());

  it('charges exactly once and resumes after 3 seconds', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 1000 });
    const flow = new ReviveFlow();
    let charges = 0;
    const now = 1000;

    expect(flow.offer(true)).toBe(true);
    expect(flow.begin(now, () => { charges++; return save.spendSparks(REVIVE_COST); })).toBe(true);
    expect(charges).toBe(1);
    expect(save.current.sparks).toBe(750);

    // A second tap cannot charge again.
    expect(flow.begin(now + 45, () => { charges++; return save.spendSparks(REVIVE_COST); })).toBe(false);
    expect(charges).toBe(1);
    expect(save.current.sparks).toBe(750);

    expect(flow.update(now + 1000).secondsLeft).toBe(2);
    expect(flow.update(now + 2000).secondsLeft).toBe(1);
    const done = flow.update(now + REVIVE_DURATION_MS);
    expect(done.success).toBe(true);
    expect(flow.currentPhase).toBe('resumed');
    expect(flow.usedThisRun).toBe(true);
  });

  it('refuses under 250 SPARKS and does not charge', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 249 });
    const flow = new ReviveFlow();
    expect(flow.offer(false)).toBe(false);
    expect(flow.begin(1000, () => save.spendSparks(REVIVE_COST))).toBe(false);
    expect(save.current.sparks).toBe(249);
  });

  it('allows one revive per run only', () => {
    const flow = new ReviveFlow();
    expect(flow.offer(true)).toBe(true);
    expect(flow.begin(1000, () => true)).toBe(true);
    flow.update(4000);
    expect(flow.offer(true)).toBe(false);
    expect(flow.begin(4000, () => true)).toBe(false);
    flow.reset();
    expect(flow.offer(true)).toBe(true);
  });

  it('cancel refunds exactly once and ends the run', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 1000 });
    const flow = new ReviveFlow();
    let refunds = 0;
    flow.offer(true);
    flow.begin(1000, () => save.spendSparks(REVIVE_COST));
    expect(save.current.sparks).toBe(750);
    expect(flow.cancel(() => { refunds++; save.refundSparks(REVIVE_COST); })).toBe(true);
    expect(refunds).toBe(1);
    expect(save.current.sparks).toBe(1000);
    expect(flow.cancel(() => { refunds++; save.refundSparks(REVIVE_COST); })).toBe(false);
    expect(refunds).toBe(1);
    expect(flow.currentPhase).toBe('ended');
  });

  it('page hide refunds and ends the run', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 1000 });
    const flow = new ReviveFlow();
    let refunds = 0;
    flow.offer(true);
    flow.begin(1000, () => save.spendSparks(REVIVE_COST));
    expect(flow.hide(() => { refunds++; save.refundSparks(REVIVE_COST); })).toBe(true);
    expect(refunds).toBe(1);
    expect(save.current.sparks).toBe(1000);
    expect(flow.isCountingDown).toBe(false);
    expect(flow.usedThisRun).toBe(true);
  });

  it('the 45 ms tap guard blocks a fast double charge', () => {
    let now = 1000;
    const guard = new TapGuard(45, () => now);
    expect(guard.allow()).toBe(true);
    now = 1040;
    expect(guard.allow()).toBe(false);
    now = 1046;
    expect(guard.allow()).toBe(true);
  });

  it('wires the guard, charge, refund and revive cues into the game', () => {
    const game = read('src', 'game', 'game.ts');
    expect(game).toMatch(/reviveTapGuard\.allow\(\)/);
    expect(game).toMatch(/spendSparks\(REVIVE_COST\)/);
    expect(game).toMatch(/refundSparks\(REVIVE_COST\)/);
    expect(game).toMatch(/audio\.play\('revive-tick'\)/);
    expect(game).toMatch(/audio\.play\('revive-success'\)/);
  });
});

describe('revived run commit', () => {
  beforeEach(() => window.localStorage.clear());

  it('commits the final score once without paying the daily or record bonus twice', () => {
    const save = new SaveStore();
    save.mergeWrite({ sparks: 1000, best: 0, daily: [] });
    const first = save.commitRun(500, 0, '2026-12-16');
    const afterFirst = save.current.sparks;
    const final = save.commitRevivedRun(first, 900, 0, '2026-12-16');

    expect(final.score).toBe(900);
    expect(final.best).toBe(900);
    expect(final.isRecord).toBe(true);
    expect(save.current.sparks).toBe(afterFirst + (final.sparks - first.sparks));
    expect(save.current.daily.filter((day) => day === '2026-12-16')).toHaveLength(1);
  });
});

describe('engine revive', () => {
  it('keeps score and time and returns the same run to playing', () => {
    const engine = new GameEngine();
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    engine.debugKill(1234);
    expect(engine.mode).toBe('dying');
    const score = engine.score;
    const time = engine.time;
    expect(engine.revive()).toBe(true);
    expect(engine.mode).toBe('running');
    expect(engine.score).toBe(score);
    expect(engine.time).toBe(time);
    expect(engine.player.alive).toBe(true);
    expect(engine.mercyTime).toBeGreaterThan(0);
  });
});
