import { describe, expect, it } from 'vitest';
import { QUICK, maxScoreAt } from '../hosting/leaderboard-rules.js';
import { PLAYER, POWER, SHIELD } from '../src/game/config';
import { quickScoreForTime } from '../src/game/quickRun';
import {
  QUICK_POWERUP,
  QUICK_POWER_DURATION,
  QUICK_POWER_KINDS,
  QUICK_POWER_SLOTS,
  createQuickPowerupState,
  isQuickPowerKind,
  quickPowerActive,
  quickPowerGhostActive,
  quickPowerHazardFactor,
  quickPowerScoreMultiplier,
  quickPowerShieldSmash,
  quickPowerY,
  quickPowerupSchedule,
  stepQuickPowerup,
  type QuickPowerSpawn,
  type QuickPowerupState,
} from '../src/game/quickPowerups';
import type { PowerKind } from '../src/game/types';

const ORB_Y = 850;
const ZERO_POWERS = { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 };

function collectTimeOf(spawn: QuickPowerSpawn): number {
  return spawn.at + (ORB_Y - spawn.spawnY) / spawn.fallSpeed;
}

function spawnAt(index: number, at: number, kind: PowerKind, x = 500): QuickPowerSpawn {
  return {
    index,
    at,
    kind,
    x,
    radius: POWER.radius,
    fallSpeed: POWER.fallSpeed,
    spawnY: QUICK_POWERUP.spawnY,
  };
}

function customState(spawns: QuickPowerSpawn[], seed = 1): QuickPowerupState {
  const st = createQuickPowerupState(seed);
  st.schedule = spawns;
  st.taken = spawns.map(() => false);
  return st;
}

function findSpawn(kind: PowerKind, needNext = false): { state: QuickPowerupState; index: number; spawn: QuickPowerSpawn } {
  for (let seed = 1; seed <= 3000; seed++) {
    const state = createQuickPowerupState(seed);
    for (let i = 0; i < state.schedule.length; i++) {
      if (state.schedule[i].kind !== kind) continue;
      if (needNext && i + 1 >= state.schedule.length) break;
      return { state, index: i, spawn: state.schedule[i] };
    }
  }
  throw new Error(`no seeded schedule with ${kind}`);
}

describe('quick power-up schedule', () => {
  it('same seed gives the same schedule twice, with fixed fair times and positions', () => {
    const a = quickPowerupSchedule(1234);
    const b = quickPowerupSchedule(1234);
    expect(a).toEqual(b);
    expect(a).toHaveLength(30);
    expect(a[0].at).toBe(QUICK_POWERUP.firstAt);
    expect(a[1].at).toBe(QUICK_POWERUP.firstAt + QUICK_POWERUP.interval);
    expect(a[a.length - 1].at).toBe(294);
    // At least 3 power-ups spawn in the first 25 s, so a typical round gets 3.
    expect(a.filter((sp) => sp.at <= 25)).toHaveLength(3);
    for (let i = 0; i < a.length; i++) {
      const sp = a[i];
      expect(sp.index).toBe(i);
      expect(QUICK_POWER_KINDS).toContain(sp.kind);
      expect(sp.x).toBeGreaterThanOrEqual(68);
      expect(sp.x).toBeLessThanOrEqual(932);
      expect(sp.radius).toBe(POWER.radius);
      expect(sp.fallSpeed).toBe(POWER.fallSpeed);
      expect(sp.spawnY).toBe(QUICK_POWERUP.spawnY);
    }
    expect(quickPowerupSchedule(4321)).not.toEqual(a);
    // Token motion is a pure function of the schedule and match time.
    const first = a[0];
    expect(quickPowerY(first, first.at)).toBe(QUICK_POWERUP.spawnY);
    expect(quickPowerY(first, first.at + 1)).toBeCloseTo(QUICK_POWERUP.spawnY + POWER.fallSpeed, 6);
    expect(quickPowerActive(first, first.at - 0.01)).toBe(false);
    expect(quickPowerActive(first, first.at)).toBe(true);
    expect(quickPowerActive(first, first.at + 100)).toBe(false);
  });

  it('both players get the same schedule and the same chances', () => {
    const a = createQuickPowerupState(2026);
    const b = createQuickPowerupState(2026);
    expect(a.schedule).toEqual(b.schedule);
    expect(a.schedule).toEqual(quickPowerupSchedule(2026));

    // Different orb paths over the first 60 s cannot change the schedule or collect anything far away.
    for (let i = 1; i <= 3600; i++) {
      const t = i / 60;
      stepQuickPowerup(a, t, 1 / 60, -1000, ORB_Y);
      stepQuickPowerup(b, t, 1 / 60, 2000, ORB_Y);
    }
    expect(a.collected).toBe(0);
    expect(b.collected).toBe(0);
    expect(a.taken.every((v) => v === false)).toBe(true);
    expect(b.taken.every((v) => v === false)).toBe(true);
    expect(a.schedule).toEqual(b.schedule);

    // Same play on both fields gives the same collection, kind and effect.
    const sp = a.schedule[2];
    const at = collectTimeOf(sp);
    const a2 = createQuickPowerupState(2026);
    const b2 = createQuickPowerupState(2026);
    stepQuickPowerup(a2, at, 1 / 60, sp.x, ORB_Y);
    stepQuickPowerup(b2, at, 1 / 60, sp.x, ORB_Y);
    expect(a2.collected).toBe(1);
    expect(b2.collected).toBe(1);
    expect(a2.taken).toEqual(b2.taken);
    expect(a2.events).toEqual(b2.events);
    expect(a2.powers).toEqual(b2.powers);
    expect(a2.shieldTime).toBe(b2.shieldTime);
    expect(a2.schedule).toEqual(b2.schedule);
  });

  it('one player collecting does not remove the pickup for the other player', () => {
    const a = createQuickPowerupState(99);
    const b = createQuickPowerupState(99);
    const sp = a.schedule[0];
    const at = collectTimeOf(sp);

    // A collects the token; B is far away and misses it.
    stepQuickPowerup(a, at, 1 / 60, sp.x, ORB_Y);
    stepQuickPowerup(b, at, 1 / 60, -1000, ORB_Y);
    expect(a.taken[0]).toBe(true);
    expect(a.collected).toBe(1);
    expect(b.taken[0]).toBe(false);
    expect(b.collected).toBe(0);
    expect(b.taken.every((v) => v === false)).toBe(true);
    expect(b.powers).toEqual(ZERO_POWERS);
    expect(b.shieldTime).toBe(0);
    expect(b.events).toHaveLength(0);
    // The token is still live on B's field, with the same kind and position.
    expect(quickPowerActive(sp, at)).toBe(true);
    expect(b.schedule[0]).toEqual(a.schedule[0]);

    // B can still collect the same token later on its own field.
    stepQuickPowerup(b, at, 1 / 60, sp.x, ORB_Y);
    expect(b.taken[0]).toBe(true);
    expect(b.collected).toBe(1);
    const aEvent = a.events.find((e) => e.type === 'collect');
    const bEvent = b.events.find((e) => e.type === 'collect');
    expect(aEvent).toBeDefined();
    expect(bEvent).toBeDefined();
    if (aEvent?.type === 'collect' && bEvent?.type === 'collect') {
      expect(aEvent.kind).toBe(sp.kind);
      expect(bEvent.kind).toBe(sp.kind);
      expect(aEvent.index).toBe(0);
      expect(bEvent.index).toBe(0);
    }
  });
});

describe('quick power-up effects and timers', () => {
  it('timed effects expire correctly and follow the protective rule', () => {
    const timed: Array<keyof typeof ZERO_POWERS> = ['slow', 'ghost', 'magnet', 'double', 'freeze'];
    for (const kind of timed) {
      const { state, index, spawn } = findSpawn(kind);
      const at = collectTimeOf(spawn);
      stepQuickPowerup(state, at, 1 / 60, spawn.x, ORB_Y);
      expect(state.taken[index]).toBe(true);
      expect(state.collected).toBe(1);
      const duration = POWER[`${kind}Duration` as 'slowDuration' | 'ghostDuration' | 'magnetDuration' | 'doubleDuration' | 'freezeDuration'];
      expect(QUICK_POWER_DURATION[kind]).toBe(duration);
      expect(state.powers[kind]).toBe(duration);
      const collect = state.events.find((e) => e.type === 'collect');
      expect(collect).toMatchObject({ type: 'collect', index, kind, duration, source: 'touch' });

      // Mid-life: still active, ticking down.
      stepQuickPowerup(state, at + 1, 0.5, -1000, ORB_Y);
      expect(state.powers[kind]).toBeCloseTo(duration - 0.5, 6);
      expect(state.events.some((e) => e.type === 'end' && e.kind === kind)).toBe(false);

      // Expire: timer is 0, an end event fires and the lock/target rules apply.
      stepQuickPowerup(state, at + duration, duration, -1000, ORB_Y);
      expect(state.powers[kind]).toBe(0);
      expect(state.events.some((e) => e.type === 'end' && e.kind === kind)).toBe(true);
      if (kind === 'slow' || kind === 'ghost' || kind === 'freeze') {
        expect(state.protectLock).toBe(POWER.lockSeconds);
      } else if (kind === 'magnet') {
        expect(state.magnetTarget).toBe(-1);
      }
    }
  });

  it('protective effects never overlap and the 2 s lock blocks a new one', () => {
    // Slow and Ghost at the same time and place: Slow is collected, Ghost is blocked.
    const spSlow = spawnAt(0, 4, 'slow');
    const spGhostSame = spawnAt(1, 4, 'ghost');
    const st = customState([spSlow, spGhostSame]);
    const at = collectTimeOf(spSlow);
    stepQuickPowerup(st, at, 1 / 60, 500, ORB_Y);
    expect(st.taken).toEqual([true, false]);
    expect(st.powers.slow).toBe(POWER.slowDuration);
    expect(st.powers.ghost).toBe(0);
    expect(st.events.filter((e) => e.type === 'collect')).toHaveLength(1);

    // Same-kind token refreshes the timer instead of adding time.
    const refresh = customState([spawnAt(0, 4, 'slow'), spawnAt(1, 4, 'slow')]);
    stepQuickPowerup(refresh, at, 1 / 60, 500, ORB_Y);
    expect(refresh.taken).toEqual([true, true]);
    expect(refresh.collected).toBe(2);
    expect(refresh.powers.slow).toBe(POWER.slowDuration);

    // After Slow ends there is a 2 s lock; a Ghost token during the lock is blocked
    // and can be collected once the lock is over.
    const lock = customState([spawnAt(0, 4, 'slow')]);
    stepQuickPowerup(lock, at, 1 / 60, 500, ORB_Y);
    stepQuickPowerup(lock, at + POWER.slowDuration, POWER.slowDuration, -1000, ORB_Y);
    expect(lock.powers.slow).toBe(0);
    expect(lock.protectLock).toBe(POWER.lockSeconds);
    const lockTime = at + POWER.slowDuration + 0.5;
    const ghostAt = lockTime - (ORB_Y - QUICK_POWERUP.spawnY) / POWER.fallSpeed;
    lock.schedule = [spawnAt(0, ghostAt, 'ghost')];
    lock.taken = [false];
    stepQuickPowerup(lock, lockTime, 1 / 60, 500, ORB_Y);
    expect(lock.taken[0]).toBe(false);
    expect(lock.powers.ghost).toBe(0);
    expect(lock.protectLock).toBeGreaterThan(0);
    stepQuickPowerup(lock, lockTime, POWER.lockSeconds, 500, ORB_Y);
    expect(lock.taken[0]).toBe(true);
    expect(lock.powers.ghost).toBe(POWER.ghostDuration);
  });

  it('aegis gives two shields and bomb is instant', () => {
    const aegis = findSpawn('aegis');
    const at = collectTimeOf(aegis.spawn);
    stepQuickPowerup(aegis.state, at, 1 / 60, aegis.spawn.x, ORB_Y);
    expect(aegis.state.taken[aegis.index]).toBe(true);
    expect(aegis.state.powers).toEqual(ZERO_POWERS);
    expect(aegis.state.shieldTime).toBe(SHIELD.duration);
    expect(aegis.state.shieldCharges).toBe(POWER.aegisCharges);
    expect(aegis.state.events.find((e) => e.type === 'collect')).toMatchObject({
      index: aegis.index,
      kind: 'aegis',
      duration: 0,
    });

    // Shield smash gives 0.6 s grace and does not shorten the shield timer.
    expect(quickPowerShieldSmash(aegis.state)).toBe(true);
    expect(aegis.state.graceTime).toBe(PLAYER.smashGrace);
    stepQuickPowerup(aegis.state, at + 1, 0.6, -1000, ORB_Y);
    expect(aegis.state.graceTime).toBe(0);
    expect(aegis.state.shieldTime).toBeCloseTo(SHIELD.duration - 0.6, 6);

    // First shield ends: the extra charge starts a fresh full shield.
    stepQuickPowerup(aegis.state, at + 2, aegis.state.shieldTime + 0.01, -1000, ORB_Y);
    expect(aegis.state.shieldTime).toBe(SHIELD.duration);
    expect(aegis.state.shieldCharges).toBe(0);
    expect(aegis.state.events.some((e) => e.type === 'shield-end')).toBe(false);

    // Second shield ends: no charges left, shield-end fires.
    stepQuickPowerup(aegis.state, at + 3, SHIELD.duration, -1000, ORB_Y);
    expect(aegis.state.shieldTime).toBe(0);
    expect(aegis.state.events.some((e) => e.type === 'shield-end')).toBe(true);
    expect(quickPowerShieldSmash(aegis.state)).toBe(false);

    const bomb = findSpawn('bomb');
    const bombAt = collectTimeOf(bomb.spawn);
    stepQuickPowerup(bomb.state, bombAt, 1 / 60, bomb.spawn.x, ORB_Y);
    expect(bomb.state.taken[bomb.index]).toBe(true);
    expect(bomb.state.collected).toBe(1);
    expect(bomb.state.powers).toEqual(ZERO_POWERS);
    expect(bomb.state.shieldTime).toBe(0);
    expect(bomb.state.events.find((e) => e.type === 'collect')).toMatchObject({
      index: bomb.index,
      kind: 'bomb',
      duration: 0,
      source: 'touch',
    });
  });

  it('magnet pulls the next token in its window and not one outside it', () => {
    const { state, index, spawn } = findSpawn('magnet', true);
    const at = collectTimeOf(spawn);
    stepQuickPowerup(state, at, 1 / 60, spawn.x, ORB_Y);
    expect(state.powers.magnet).toBe(POWER.magnetDuration);
    const next = state.schedule[index + 1];
    expect(next.at - at).toBeLessThanOrEqual(POWER.magnetDuration);
    expect(state.magnetTarget).toBe(index + 1);

    // No touch: the orb is far away; the next token is still pulled in at spawn.
    stepQuickPowerup(state, next.at + 0.01, 1 / 60, -1000, ORB_Y);
    expect(state.taken[index + 1]).toBe(true);
    expect(state.collected).toBe(2);
    expect(state.events.find((e) => e.type === 'collect')).toMatchObject({
      index: index + 1,
      kind: next.kind,
      source: 'magnet',
    });

    // A next spawn outside the 6 s window is not pulled.
    const outside = customState([spawnAt(0, 4, 'magnet'), spawnAt(1, 30, 'slow')]);
    const magnetAt = collectTimeOf(outside.schedule[0]);
    stepQuickPowerup(outside, magnetAt, 1 / 60, 500, ORB_Y);
    expect(outside.powers.magnet).toBe(POWER.magnetDuration);
    expect(outside.magnetTarget).toBe(-1);
    const slowAt = collectTimeOf(outside.schedule[1]);
    stepQuickPowerup(outside, slowAt, 1 / 60, -1000, ORB_Y);
    expect(outside.taken[1]).toBe(false);
    expect(outside.collected).toBe(1);
  });

  it('exposes effect helpers and Double Points stays under the server cap', () => {
    expect(QUICK_POWER_SLOTS).toEqual(['slow', 'ghost', 'magnet', 'double', 'freeze']);
    expect(QUICK_POWER_KINDS).toEqual(['slow', 'ghost', 'magnet', 'double', 'freeze', 'aegis', 'bomb']);
    for (const kind of QUICK_POWER_KINDS) expect(POWER.weights[kind]).toBeGreaterThan(0);
    expect(Object.values(POWER.weights).reduce((sum, w) => sum + w, 0)).toBe(100);
    expect(POWER.weights).toEqual({ slow: 17, ghost: 12, magnet: 22, double: 27, freeze: 9, aegis: 6, bomb: 7 });
    expect(QUICK_POWER_DURATION.slow).toBe(POWER.slowDuration);
    expect(QUICK_POWER_DURATION.ghost).toBe(POWER.ghostDuration);
    expect(QUICK_POWER_DURATION.magnet).toBe(POWER.magnetDuration);
    expect(QUICK_POWER_DURATION.double).toBe(POWER.doubleDuration);
    expect(QUICK_POWER_DURATION.freeze).toBe(POWER.freezeDuration);
    expect(QUICK_POWER_DURATION.aegis).toBe(0);
    expect(QUICK_POWER_DURATION.bomb).toBe(0);

    const st = createQuickPowerupState(42);
    expect(quickPowerGhostActive(st)).toBe(false);
    expect(quickPowerHazardFactor(st)).toBe(1);
    expect(quickPowerScoreMultiplier(st)).toBe(1);
    expect(quickPowerShieldSmash(st)).toBe(false);
    st.powers.slow = 1;
    expect(quickPowerHazardFactor(st)).toBe(POWER.slowFactor);
    expect(quickPowerScoreMultiplier(st)).toBe(1);
    st.powers.freeze = 1;
    expect(quickPowerHazardFactor(st)).toBe(0);
    st.powers.ghost = 1;
    expect(quickPowerGhostActive(st)).toBe(true);
    st.powers.double = 1;
    expect(quickPowerScoreMultiplier(st)).toBe(POWER.doubleMultiplier);

    // Double lasts 8 s with 10 s between tokens: at most 80% coverage, and even that
    // worst case stays under the existing Worker score limit at 300 s.
    const coverage = QUICK_POWER_DURATION.double / QUICK_POWERUP.interval;
    expect(coverage).toBeLessThanOrEqual(0.8);
    const base = quickScoreForTime(QUICK.MAX_TIME_MS);
    expect(base).toBe(12212);
    expect(Math.ceil(base * (1 + coverage))).toBeLessThanOrEqual(maxScoreAt(QUICK.MAX_TIME_MS));
  });

  it('bad seeds, bad times, bad dt, bad orb values and unknown kinds do not crash', () => {
    const badSeeds: unknown[] = [NaN, Infinity, -Infinity, -5, 3.9, 1e20, undefined, null, 'abc', {}];
    for (const seed of badSeeds) {
      const st = createQuickPowerupState(seed as number);
      expect(st.schedule).toHaveLength(30);
      expect(Number.isInteger(st.seed)).toBe(true);
      expect(st.seed).toBeGreaterThanOrEqual(0);
      expect(st.seed).toBeLessThanOrEqual(0xffff);
      for (const sp of st.schedule) {
        expect(QUICK_POWER_KINDS).toContain(sp.kind);
        expect(sp.x).toBeGreaterThanOrEqual(68);
        expect(sp.x).toBeLessThanOrEqual(932);
      }
    }
    expect(createQuickPowerupState(NaN).seed).toBe(0);
    expect(createQuickPowerupState(70000).seed).toBe(70000 & 0xffff);
    expect(quickPowerupSchedule(NaN)).toEqual(quickPowerupSchedule(0));

    const st = createQuickPowerupState(42);
    st.powers.slow = 1;
    expect(() => stepQuickPowerup(st, NaN, NaN, NaN, NaN)).not.toThrow();
    expect(st.powers.slow).toBe(1);
    expect(Array.isArray(st.events)).toBe(true);
    expect(() => stepQuickPowerup(st, 10, -5, NaN, NaN)).not.toThrow();
    expect(st.powers.slow).toBe(1);
    expect(() => stepQuickPowerup(st, Infinity, -Infinity, Infinity, -Infinity)).not.toThrow();
    expect(() => stepQuickPowerup(null as unknown as QuickPowerupState, 10, 0.016, 500, ORB_Y)).not.toThrow();
    expect(() => stepQuickPowerup({} as unknown as QuickPowerupState, 10, 0.016, 500, ORB_Y)).not.toThrow();

    // Unknown kind in a forged schedule is ignored, not collected.
    expect(isQuickPowerKind('teleport')).toBe(false);
    expect(isQuickPowerKind(undefined)).toBe(false);
    for (const kind of QUICK_POWER_KINDS) expect(isQuickPowerKind(kind)).toBe(true);
    const unknown = createQuickPowerupState(42);
    const badSpawn = { ...spawnAt(0, 4, 'slow', 500), kind: 'teleport' as PowerKind };
    unknown.schedule = [badSpawn];
    unknown.taken = [false];
    const at = collectTimeOf(badSpawn);
    expect(() => stepQuickPowerup(unknown, at, 1 / 60, 500, ORB_Y)).not.toThrow();
    expect(unknown.collected).toBe(0);
    expect(unknown.taken[0]).toBe(false);
    expect(unknown.powers).toEqual(ZERO_POWERS);
  });
});
