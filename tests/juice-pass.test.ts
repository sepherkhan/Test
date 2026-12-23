import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { TUNING } from '../src/game/config';
import { getLevel } from '../src/game/levels';
import {
  CONFETTI_PALETTE,
  JUICE_CONFETTI_MAX,
  JUICE_PALETTE,
  JUICE_PASS,
  hitStopMs,
  isRedHue,
} from '../src/game/juice';
import type { ControlState } from '../src/game/types';

const IDLE: ControlState = { axis: 0, dragTargetX: null, snap: false };
const LAYOUT = { width: 1000, height: 1000, bottomOffset: 150 };

function makeEngine(level = null as ReturnType<typeof getLevel> | null): GameEngine {
  const engine = new GameEngine({ onEvent: () => undefined, reducedMotion: false });
  engine.reset(LAYOUT, level);
  engine.mercyTime = 0;
  engine.graceTime = 0;
  return engine;
}

function confettiItems(engine: GameEngine) {
  return engine.particles.items.filter((p) => p.shape === 'confetti');
}

describe('Q1 juice pass: hit-stop', () => {
  it('clamps the helper to the 45-70 ms window and hits 45-70 ms on death', () => {
    expect(hitStopMs('death')).toBeGreaterThanOrEqual(45);
    expect(hitStopMs('death')).toBeLessThanOrEqual(70);
    expect(hitStopMs('boss')).toBeGreaterThanOrEqual(45);
    expect(hitStopMs('boss')).toBeLessThanOrEqual(70);
    expect(hitStopMs('death', 1)).toBe(45);
    expect(hitStopMs('boss', 999)).toBe(70);

    const engine = makeEngine();
    engine.debugKill(120);
    const juice = engine.juiceState;
    expect(juice.lastFreeze).toBeGreaterThanOrEqual(45);
    expect(juice.lastFreeze).toBeLessThanOrEqual(70);
    expect(juice.lastHitStop).toEqual({ kind: 'death', ms: juice.lastFreeze });
    expect(juice.freezeMs).toBe(juice.lastFreeze);
    expect(juice.shakePeak).toBe(JUICE_PASS.shake.death);
    expect(juice.lastShake?.amount).toBe(JUICE_PASS.shake.death);
  });

  it('freezes the existing step briefly, then resumes the same dt without losing time', () => {
    const engine = makeEngine();
    engine.hitStop('boss', 50);
    expect(engine.juiceState.freezeMs).toBe(50);
    expect(engine.juiceState.lastHitStop).toEqual({ kind: 'boss', ms: 50 });

    const dt = 0.016;
    const startTime = engine.time;
    let frames = 0;
    while (engine.freezeTime > 0 && frames < 10) {
      engine.update(dt, IDLE);
      expect(engine.time).toBe(startTime);
      frames++;
    }
    expect(frames).toBeLessThanOrEqual(5);
    expect(frames).toBeGreaterThan(0);
    expect(engine.juiceState.freezeMs).toBe(0);

    const resumeTime = engine.time;
    engine.update(dt, IDLE);
    expect(engine.time).toBeCloseTo(resumeTime + dt, 8);
    expect(engine.juiceState.freezeMs).toBe(0);
  });

  it('fires 45-70 ms hit-stop and a small shake on a clean boss pip', () => {
    const engine = makeEngine(getLevel(75));
    const internal = engine as unknown as {
      finishBossBeat: (exitTime: number, missing: boolean) => void;
      boss5: {
        activeKind: string | null;
        activeClean: boolean;
        activeSpawnAt: number;
        activeWallId: number;
        beat: number;
        attempt: number;
        pips: number;
      };
    };
    internal.boss5.activeKind = 'wall';
    internal.boss5.activeClean = true;
    internal.boss5.activeSpawnAt = 0;
    internal.boss5.activeWallId = 99999;
    internal.boss5.beat = 0;
    internal.boss5.attempt = 1;
    internal.finishBossBeat(1.25, false);

    const juice = engine.juiceState;
    expect(juice.lastHitStop?.kind).toBe('boss');
    expect(juice.lastFreeze).toBeGreaterThanOrEqual(45);
    expect(juice.lastFreeze).toBeLessThanOrEqual(70);
    expect(juice.lastShake).toEqual({ amount: JUICE_PASS.shake.boss, ms: JUICE_PASS.shake.bossMs });
    expect(juice.shake).toBe(JUICE_PASS.shake.boss);
  });
});

describe('Q1 juice pass: Reduce Motion and Calm Play', () => {
  it('skips hit-stop, shake, flash and confetti under Reduce Motion', () => {
    const engine = new GameEngine({ onEvent: () => undefined, reducedMotion: true });
    engine.reset(LAYOUT);
    engine.hitStop('death');
    engine.hitStop('boss');
    engine.shakeWith(12, 300);
    engine.flashEdge();
    engine.levelClearFx();
    engine.confettiBurst('newBest');
    engine.confettiBurst('clear');
    engine.confettiBurst('achievement');
    engine.debugKill(50);

    const juice = engine.juiceState;
    expect(juice.freezeMs).toBe(0);
    expect(juice.lastFreeze).toBeNull();
    expect(juice.lastHitStop).toBeNull();
    expect(juice.shake).toBe(0);
    expect(juice.flash).toBe(0);
    expect(juice.confetti).toBe(0);
    expect(juice.lastConfetti).toBeNull();
  });

  it('skips hit-stop, shake, flash and confetti under Calm Play', () => {
    const engine = makeEngine();
    engine.setCalm(true, true);
    engine.hitStop('death');
    engine.shakeWith(12, 300);
    engine.flashEdge();
    engine.levelClearFx();
    engine.confettiBurst('newBest');
    engine.confettiBurst('clear');
    engine.confettiBurst('achievement');
    engine.debugKill(50);

    const juice = engine.juiceState;
    expect(juice.freezeMs).toBe(0);
    expect(juice.lastFreeze).toBeNull();
    expect(juice.lastHitStop).toBeNull();
    expect(juice.shake).toBe(0);
    expect(juice.flash).toBe(0);
    expect(juice.confetti).toBe(0);
    expect(juice.lastConfetti).toBeNull();
  });
});

describe('Q1 juice pass: canvas flash and confetti', () => {
  it('flashes the edge and bursts confetti on level clear, and fades within the lifetime', () => {
    const engine = makeEngine(getLevel(1));
    const target = getLevel(1).target;
    engine.time = target - 0.01;
    engine.update(0.02, IDLE);

    const juice = engine.juiceState;
    expect(juice.lastConfetti?.kind).toBe('clear');
    expect(juice.confetti).toBeGreaterThan(0);
    expect(juice.confetti).toBeLessThanOrEqual(JUICE_CONFETTI_MAX);
    expect(juice.flash).toBeGreaterThan(0);
    expect(juice.flashRgb).toBe(JUICE_PASS.flash.rgb);
    expect(isRedHue(juice.flashRgb)).toBe(false);

    for (const p of confettiItems(engine)) {
      expect(p.maxLife).toBeLessThan(1.2);
      expect(JUICE_PALETTE).toContain(p.rgb);
      expect(isRedHue(p.rgb)).toBe(false);
    }
    // Advance visuals past 1.2 s: every confetti particle is gone and the flash has decayed.
    for (let i = 0; i < 80; i++) engine.updateOverlay(0.016);
    expect(confettiItems(engine).length).toBe(0);
    expect(engine.flash).toBe(0);
  });

  it('caps confetti at 60 particles, respects the frame density budget and clamps life under 1.2 s', () => {
    const engine = makeEngine();
    for (let i = 0; i < 20; i++) engine.confettiBurst('clear');
    let items = confettiItems(engine);
    expect(items.length).toBeLessThanOrEqual(JUICE_CONFETTI_MAX);
    expect(items.length).toBeGreaterThan(0);
    expect(engine.particles.items.length).toBeLessThanOrEqual(TUNING.maxParticles);
    for (const p of items) {
      expect(p.maxLife).toBeLessThan(1.2);
      expect(p.life).toBeLessThan(1.2);
    }

    // A heavy gauntlet / softer-effects density budget trims the burst further.
    engine.debugClearFx();
    engine.updateOverlay(0.001); // refresh density from softer/gauntlet state
    engine.setSofterEffects(true);
    engine.confettiBurst('clear');
    engine.updateOverlay(0.016);
    items = confettiItems(engine);
    expect(items.length).toBeLessThan(JUICE_CONFETTI_MAX);
    expect(engine.particles.items.length).toBeLessThanOrEqual(Math.round(TUNING.maxParticles * 0.35));
  });

  it('uses only the cyan/pink/violet/amber palette and rejects red hues', () => {
    expect(CONFETTI_PALETTE).toBe(JUICE_PALETTE);
    expect(new Set(JUICE_PALETTE)).toEqual(new Set(['53,242,255', '255,62,165', '179,136,255', '255,211,77']));
    for (const rgb of JUICE_PALETTE) {
      expect(isRedHue(rgb)).toBe(false);
      expect(JUICE_PASS.confetti.palette).toContain(rgb);
    }
    expect(isRedHue(JUICE_PASS.flash.rgb)).toBe(false);
    expect(isRedHue('255,45,85')).toBe(true);
    expect(isRedHue('255,107,129')).toBe(true);

    const engine = makeEngine();
    engine.flashEdge(0.5, '255,0,0');
    expect(engine.flash).toBe(0);
    engine.flashEdge(0.5, JUICE_PASS.flash.rgb);
    expect(engine.flash).toBeCloseTo(0.5, 6);
    expect(engine.juiceState.flashRgb).toBe(JUICE_PASS.flash.rgb);
  });
});
