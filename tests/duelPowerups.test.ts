import { describe, expect, it } from 'vitest';
import { DIFFICULTY, POWER } from '../src/game/config';
import { decodeDuelCode, encodeDuelCode } from '../src/game/duelCode';
import {
  DUEL,
  createDuelState,
  duelSnapshot,
  duelView,
  stepDuel,
  type DuelHazard,
  type DuelInput,
  type QuickDuelRuntime,
} from '../src/game/duelSim';
import { QUICK_MECH, quickMechTimeline } from '../src/game/quickMechanics';
import { createQuickPowerupState, quickPowerupSchedule } from '../src/game/quickPowerups';
import { createQuickRun, resyncQuickRun, stepQuickRun, type QuickRun } from '../src/game/quickRun';
import type { PowerKind } from '../src/game/types';

const IDLE: DuelInput = { axis: 0, dragTargetX: null, snap: false, speedScale: 1 };
const SEED = 2026;
const TARGET_CS = 4235;

function quick(run: QuickRun): QuickDuelRuntime {
  const runtime = run.sim.quick;
  if (!runtime) throw new Error('duel quick runtime missing');
  return runtime;
}

/** A duel run that cannot die and, by default, collects no tokens. */
function makeSafeDuelRun(seed = SEED, ghost = true, noTokens = true): QuickRun {
  const run = createQuickRun(seed);
  const runtime = quick(run);
  if (ghost) runtime.powerups.powers.ghost = 1e9;
  if (noTokens) runtime.powerups.taken.fill(true);
  return run;
}

function seedWithFirstKind(kind: PowerKind): number {
  for (let seed = 1; seed <= 3000; seed++) {
    if (createQuickPowerupState(seed).schedule[0]?.kind === kind) return seed;
  }
  throw new Error(`no duel seed with first token ${kind}`);
}

function injectHazard(
  run: QuickRun,
  id: number,
  x: number,
  y: number,
  extra: Partial<DuelHazard> = {},
): DuelHazard {
  const hazard: DuelHazard = {
    id,
    kind: 'block',
    x,
    y,
    w: 64,
    h: 44,
    vx: 0,
    vy: 0,
    phase: 0,
    bounce: true,
    prevX: x,
    prevY: y,
    ...extra,
  };
  run.sim.hazards.push(hazard);
  return hazard;
}

describe('DUEL A FRIEND: shared runtime and seed', () => {
  it('the handshake seed makes identical power-up and mechanic event lists on both clients', () => {
    const code = encodeDuelCode(SEED, TARGET_CS);
    const decoded = decodeDuelCode(code);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.payload.seed).toBe(SEED);

    const setter = createQuickRun(decoded.payload.seed);
    const chaser = createQuickRun(decoded.payload.seed);
    const a = quick(setter);
    const b = quick(chaser);

    expect(a.powerups.seed).toBe(SEED & 0xffff);
    expect(a.powerups.schedule).toEqual(quickPowerupSchedule(SEED));
    expect(a.mech.timeline).toEqual(quickMechTimeline(SEED));
    expect(b.powerups.schedule).toEqual(a.powerups.schedule);
    expect(b.mech.timeline).toEqual(a.mech.timeline);

    // Same schedule and salt as QUICK MATCH, different seed gives a different list.
    const quickMatch = createQuickRun(SEED);
    expect(quick(quickMatch).powerups.schedule).toEqual(a.powerups.schedule);
    expect(quick(quickMatch).mech.timeline).toEqual(a.mech.timeline);
    const other = quick(createQuickRun(SEED + 1));
    expect(other.powerups.schedule).not.toEqual(a.powerups.schedule);
    expect(other.mech.timeline).not.toEqual(a.mech.timeline);

    // Same inputs on both clients give the same event log and final state.
    const eventSeed = seedWithFirstKind('double');
    const eventCode = encodeDuelCode(eventSeed, TARGET_CS);
    const eventDecoded = decodeDuelCode(eventCode);
    expect(eventDecoded.ok).toBe(true);
    if (!eventDecoded.ok) return;
    const eventSetter = createQuickRun(eventDecoded.payload.seed);
    const eventChaser = createQuickRun(eventDecoded.payload.seed);
    const ea = quick(eventSetter);
    const eb = quick(eventChaser);
    ea.powerups.powers.ghost = 1e9;
    eb.powerups.powers.ghost = 1e9;
    const spawn = ea.powerups.schedule[0];
    const input: DuelInput = { axis: 0, dragTargetX: spawn.x, snap: true, speedScale: 1 };
    const eventsA: unknown[] = [];
    const eventsB: unknown[] = [];
    const stagesA: number[] = [];
    const stagesB: number[] = [];
    let lastStageA = -1;
    let lastStageB = -1;

    for (let i = 0; i < 7200; i++) {
      stepQuickRun(eventSetter, input);
      stepQuickRun(eventChaser, input);
      input.snap = false;
      if (ea.powerups.events.length > 0) eventsA.push(...ea.powerups.events);
      if (eb.powerups.events.length > 0) eventsB.push(...eb.powerups.events);
      if (ea.lastEventIndex !== lastStageA) {
        lastStageA = ea.lastEventIndex;
        stagesA.push(lastStageA);
      }
      if (eb.lastEventIndex !== lastStageB) {
        lastStageB = eb.lastEventIndex;
        stagesB.push(lastStageB);
      }
      if (ea.powerups.collected > 0 && eb.powerups.collected > 0) {
        // Keep only the first pickup here so no later token overwrites Ghost.
        ea.powerups.taken.fill(true);
        eb.powerups.taken.fill(true);
      }
    }

    expect(eventSetter.sim.step).toBe(7200);
    expect(eventChaser.sim.step).toBe(7200);
    expect(ea.powerups.collected).toBeGreaterThanOrEqual(1);
    expect(eb.powerups.collected).toBe(ea.powerups.collected);
    expect(eventsA.length).toBeGreaterThan(0);
    expect(eventsA).toEqual(eventsB);
    expect(stagesA.length).toBeGreaterThan(0);
    expect(stagesA).toEqual(stagesB);
    expect(ea.lastEventIndex).toBe(eb.lastEventIndex);
    expect(duelSnapshot(eventSetter.sim)).toEqual(duelSnapshot(eventChaser.sim));

    // A different orb path never changes the shared schedule or timeline.
    const moving = makeSafeDuelRun(SEED);
    resyncQuickRun(moving, 7200, { axis: 1, dragTargetX: null, snap: false, speedScale: 1 });
    expect(quick(moving).powerups.schedule).toEqual(a.powerups.schedule);
    expect(quick(moving).mech.timeline).toEqual(a.mech.timeline);
  });

  it('a pickup collected by one player stays on the rival field', () => {
    const seed = seedWithFirstKind('double');
    const spawn = createQuickPowerupState(seed).schedule[0];
    const setter = createQuickRun(seed);
    const chaser = createQuickRun(seed);
    quick(setter).powerups.shieldTime = 1e9;
    quick(chaser).powerups.shieldTime = 1e9;
    const farX = spawn.x > 500 ? 40 : 960;
    const inputA: DuelInput = { axis: 0, dragTargetX: spawn.x, snap: true, speedScale: 1 };
    const inputB: DuelInput = { axis: 0, dragTargetX: farX, snap: true, speedScale: 1 };
    const collectTime = spawn.at + (DUEL.orbY - spawn.spawnY) / spawn.fallSpeed;

    let guard = 0;
    while (
      quick(setter).powerups.collected === 0 &&
      setter.sim.time < collectTime + 1.2 &&
      guard++ < 2000
    ) {
      stepQuickRun(setter, inputA);
      stepQuickRun(chaser, inputB);
      inputA.snap = false;
      inputB.snap = false;
    }

    expect(quick(setter).powerups.collected).toBe(1);
    expect(quick(setter).powerups.taken[0]).toBe(true);
    expect(quick(setter).powerups.powers.double).toBeCloseTo(POWER.doubleDuration, 5);
    expect(quick(setter).powerups.events.find((e) => e.type === 'collect')).toMatchObject({
      type: 'collect',
      index: 0,
      kind: 'double',
      source: 'touch',
    });

    // The rival did not collect it and still sees the token on its own field.
    expect(duelView(setter.sim, 1).quick?.rivalTokens[0]).toMatchObject({ index: 0, kind: 'double' });
    expect(quick(chaser).powerups.taken[0]).toBe(false);
    expect(quick(chaser).powerups.collected).toBe(0);
    expect(quick(chaser).powerups.powers.double).toBe(0);
    expect(duelView(setter.sim, 1).quick?.tokens.some((t) => t.index === 0)).toBe(false);
    // Presentation only: the taken token still shows as a rival token on the collector's field.
    expect(duelView(setter.sim, 1).quick?.rivalTokens.some((t) => t.index === 0)).toBe(true);
    expect(duelView(chaser.sim, 1).quick?.tokens.some((t) => t.index === 0)).toBe(true);
    expect(duelView(chaser.sim, 1).quick?.rivalTokens.some((t) => t.index === 0)).toBe(false);

    // The rival can still collect the same token on its own field.
    const bInput: DuelInput = { axis: 0, dragTargetX: spawn.x, snap: true, speedScale: 1 };
    guard = 0;
    while (quick(chaser).powerups.collected === 0 && guard++ < 300 && !chaser.finished) {
      stepQuickRun(chaser, bInput);
      bInput.snap = false;
    }
    expect(quick(chaser).powerups.taken[0]).toBe(true);
    expect(quick(chaser).powerups.collected).toBe(1);
    expect(quick(chaser).powerups.powers.double).toBeCloseTo(POWER.doubleDuration, 5);
    expect(quick(setter).powerups.collected).toBe(1);
    expect(quick(setter).powerups.taken[0]).toBe(true);
  });

  it('power-up effects apply only to the collecting player field', () => {
    // Slow-Mo: only the collector's hazards move at 60% speed.
    const slowSeed = seedWithFirstKind('slow');
    const slowSpawn = createQuickPowerupState(slowSeed).schedule[0];
    const a = createQuickRun(slowSeed);
    const b = createQuickRun(slowSeed);
    quick(a).powerups.shieldTime = 1e9;
    quick(b).powerups.shieldTime = 1e9;
    a.sim.spawnTimer = 9999;
    b.sim.spawnTimer = 9999;
    const inputA: DuelInput = { axis: 0, dragTargetX: slowSpawn.x, snap: true, speedScale: 1 };
    const inputB: DuelInput = { axis: 0, dragTargetX: slowSpawn.x > 500 ? 40 : 960, snap: true, speedScale: 1 };
    let guard = 0;
    while (quick(a).powerups.collected === 0 && guard++ < 2000 && !a.finished) {
      stepQuickRun(a, inputA);
      stepQuickRun(b, inputB);
      inputA.snap = false;
      inputB.snap = false;
    }
    expect(quick(a).powerups.powers.slow).toBeCloseTo(POWER.slowDuration, 5);
    expect(quick(b).powerups.powers.slow).toBe(0);
    expect(quick(b).powerups.collected).toBe(0);

    const hA = injectHazard(a, 9101, 100, 200, { vy: 100 });
    const hB = injectHazard(b, 9102, 100, 200, { vy: 100 });
    const yA = hA.y;
    const yB = hB.y;
    stepQuickRun(a, IDLE);
    stepQuickRun(b, IDLE);
    expect(hA.y - yA).toBeCloseTo(100 * DUEL.stepDt * POWER.slowFactor, 9);
    expect(hB.y - yB).toBeCloseTo(100 * DUEL.stepDt, 9);
    expect(quick(a).powerups.taken[0]).toBe(true);
    expect(quick(b).powerups.taken[0]).toBe(false);

    // Bomb: clears only the collector's local hazards.
    const bombSeed = seedWithFirstKind('bomb');
    const bombSpawn = createQuickPowerupState(bombSeed).schedule[0];
    const c = createQuickRun(bombSeed);
    const d = createQuickRun(bombSeed);
    quick(c).powerups.shieldTime = 1e9;
    quick(d).powerups.shieldTime = 1e9;
    c.sim.spawnTimer = 9999;
    d.sim.spawnTimer = 9999;
    const keepC = injectHazard(c, 9201, 100, 350, { vy: 0 });
    const keepD = injectHazard(d, 9202, 100, 350, { vy: 0 });
    const inputC: DuelInput = { axis: 0, dragTargetX: bombSpawn.x, snap: true, speedScale: 1 };
    const inputD: DuelInput = { axis: 0, dragTargetX: bombSpawn.x > 500 ? 40 : 960, snap: true, speedScale: 1 };
    guard = 0;
    while (quick(c).powerups.collected === 0 && guard++ < 2000 && !c.finished) {
      stepQuickRun(c, inputC);
      stepQuickRun(d, inputD);
      inputC.snap = false;
      inputD.snap = false;
    }
    expect(quick(c).powerups.collected).toBe(1);
    expect(quick(c).powerups.events.find((e) => e.type === 'collect')?.kind).toBe('bomb');
    expect(c.sim.hazards.some((o) => o.id === keepC.id)).toBe(false);
    expect(d.sim.hazards.some((o) => o.id === keepD.id)).toBe(true);
    expect(quick(d).powerups.collected).toBe(0);
  });
});

describe('DUEL A FRIEND: pause, resync and cap', () => {
  it('pause and resync give the same state as a continuous run', () => {
    const seed = seedWithFirstKind('double');
    const prepare = (): QuickRun => {
      const run = makeSafeDuelRun(seed, true, false);
      // Keep the first token (Double) so the run collects it, then no later token
      // can overwrite the Ghost safety state.
      quick(run).powerups.taken.fill(true);
      quick(run).powerups.taken[0] = false;
      return run;
    };
    const continuous = prepare();
    const spawn = quick(continuous).powerups.schedule[0];
    const drive: DuelInput = { axis: 0, dragTargetX: spawn.x, snap: true, speedScale: 1 };
    resyncQuickRun(continuous, 6600, drive);
    expect(quick(continuous).powerups.collected).toBeGreaterThanOrEqual(1);

    const paused = prepare();
    resyncQuickRun(paused, 1500, drive);
    const beforePause = duelSnapshot(paused.sim);
    // While paused no time is fed to the sim, so its state does not change.
    expect(duelSnapshot(paused.sim)).toEqual(beforePause);

    // Resume and catch up with the existing resync helper.
    resyncQuickRun(paused, 6600, { ...drive, snap: false });
    expect(paused.sim.step).toBe(6600);
    expect(duelSnapshot(paused.sim)).toEqual(duelSnapshot(continuous.sim));
    expect(quick(paused).powerups.schedule).toEqual(quick(continuous).powerups.schedule);
    expect(quick(paused).powerups.taken).toEqual(quick(continuous).powerups.taken);
    expect(quick(paused).powerups.powers).toEqual(quick(continuous).powerups.powers);
    expect(quick(paused).powerups.collected).toBe(quick(continuous).powerups.collected);
    expect(quick(paused).mech.index).toBe(quick(continuous).mech.index);
    expect(quick(paused).mech.phase).toBe(quick(continuous).mech.phase);
    expect(quick(paused).lastEventIndex).toBe(quick(continuous).lastEventIndex);
    expect(duelView(paused.sim, 1).quick?.events).toEqual(duelView(continuous.sim, 1).quick?.events);
    expect(paused.score).toBeCloseTo(continuous.score, 9);

    // A late client that catches up in bounded chunks gets the same event list and state.
    const late = prepare();
    const lateInput = { ...drive };
    let guard = 0;
    while (late.sim.step < 6600 && guard++ < 20) {
      const target = Math.min(6600, late.sim.step + 500);
      resyncQuickRun(late, target, lateInput, 500);
      lateInput.snap = false;
    }
    expect(late.sim.step).toBe(6600);
    expect(duelSnapshot(late.sim)).toEqual(duelSnapshot(continuous.sim));
    expect(quick(late).powerups.taken).toEqual(quick(continuous).powerups.taken);
    expect(quick(late).mech.index).toBe(quick(continuous).mech.index);
    expect(quick(late).lastEventIndex).toBe(quick(continuous).lastEventIndex);
  });

  it('the round ends cleanly at 300 s and keeps the shared timeline fair', () => {
    const run = makeSafeDuelRun(SEED);
    const runtime = quick(run);
    const timeline = runtime.mech.timeline;
    expect(timeline.length).toBeGreaterThan(0);

    let prevEnd = -Infinity;
    for (const ev of timeline) {
      expect(ev.warningLead, ev.code).toBeGreaterThanOrEqual(QUICK_MECH.minWarning);
      expect(ev.warnAt, ev.code).toBeGreaterThanOrEqual(prevEnd);
      expect(ev.end, ev.code).toBeLessThanOrEqual(QUICK_MECH.matchSeconds + 1e-9);
      expect(ev.cost, ev.code).toBeGreaterThanOrEqual(1);
      expect(ev.cost, ev.code).toBeLessThanOrEqual(DIFFICULTY.maxHazards);
      if (ev.gap > 0) expect(ev.gap, ev.code).toBeGreaterThanOrEqual(QUICK_MECH.minGap);
      if (ev.gap2 > 0) expect(ev.gap2, ev.code).toBeGreaterThanOrEqual(QUICK_MECH.minDoubleGap);
      prevEnd = ev.end;
    }

    let maxHazards = 0;
    let sawWarning = false;
    let sawActive = false;
    let guard = 0;
    while (run.sim.mode === 'running' && guard++ < DUEL.maxSteps + 5) {
      stepQuickRun(run, IDLE);
      if (run.sim.hazards.length > maxHazards) maxHazards = run.sim.hazards.length;
      if (runtime.mech.phase === 'warning') sawWarning = true;
      if (runtime.mech.phase === 'active') sawActive = true;
    }

    expect(run.finished).toBe(true);
    expect(run.reason).toBe('max');
    expect(run.sim.mode).toBe('max');
    expect(run.sim.step).toBe(DUEL.maxSteps);
    expect(run.sim.time).toBe(300);
    expect(run.sim.centis).toBe(DUEL.maxCentis);
    expect(run.sim.centis).toBe(30000);
    expect(maxHazards).toBeLessThanOrEqual(DIFFICULTY.maxHazards);
    expect(sawWarning).toBe(true);
    expect(sawActive).toBe(true);

    const done = duelSnapshot(run.sim);
    const view = duelView(run.sim, 1);
    expect(view.mode).toBe('max');
    expect(view.level).toBe(7);
    expect(view.quick).toBeDefined();
    expect(() => stepQuickRun(run, IDLE)).not.toThrow();
    expect(() => resyncQuickRun(run, DUEL.maxSteps, IDLE)).not.toThrow();
    expect(duelSnapshot(run.sim)).toEqual(done);

    // The direct fixed-step path also ends on the exact 300 s step.
    const direct = createDuelState(SEED, true);
    expect(direct.quick).not.toBeNull();
    direct.quick!.powerups.powers.ghost = 1e9;
    direct.quick!.powerups.taken.fill(true);
    const directInput: DuelInput = { ...IDLE };
    for (let i = 0; i < DUEL.maxSteps; i++) stepDuel(direct, directInput);
    expect(direct.mode).toBe('max');
    expect(direct.step).toBe(DUEL.maxSteps);
    expect(direct.time).toBe(300);
    expect(direct.centis).toBe(DUEL.maxCentis);
  });
});
