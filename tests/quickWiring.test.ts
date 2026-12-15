import { describe, expect, it } from 'vitest';
import { maxScoreAt } from '../hosting/leaderboard-rules.js';
import { DIFFICULTY, POWER, SHIELD } from '../src/game/config';
import {
  DUEL,
  createDuelState,
  duelSnapshot,
  duelView,
  type DuelHazard,
  type DuelSimState,
  type QuickDuelRuntime,
} from '../src/game/duelSim';
import { MECH } from '../src/game/mechanics';
import {
  QUICK_MECH,
  QUICK_MECH_CODES,
  quickMechFanAngle,
  quickMechGapCentre,
  quickMechSpeedFactorAt,
  quickMechTimeline,
  type QuickMechEvent,
} from '../src/game/quickMechanics';
import {
  QUICK_POWER_KINDS,
  createQuickPowerupState,
  quickPowerScoreMultiplier,
} from '../src/game/quickPowerups';
import {
  createQuickRun,
  quickRunScore,
  quickRunTMs,
  quickScoreForTime,
  quickScoreRateAt,
  resyncQuickRun,
  stepQuickRun,
  type QuickRun,
} from '../src/game/quickRun';
import type { DuelInput } from '../src/game/duelSim';
import type { PowerKind } from '../src/game/types';

const IDLE: DuelInput = { axis: 0, dragTargetX: null, snap: false, speedScale: 1 };
const SEED = 2026;

function runtime(run: QuickRun): QuickDuelRuntime {
  const quick = run.sim.quick;
  if (!quick) throw new Error('quick runtime missing');
  return quick;
}

/** A run that cannot die and collects no tokens, for stage/power-up timeline tests. */
function makeSafeRun(seed = SEED, ghost = true, noTokens = true): QuickRun {
  const run = createQuickRun(seed);
  const quick = runtime(run);
  if (ghost) quick.powerups.powers.ghost = 1e9;
  if (noTokens) quick.powerups.taken.fill(true);
  return run;
}

function advanceToSteps(run: QuickRun, targetSteps: number, input: DuelInput = IDLE): QuickRun {
  let guard = 0;
  while (!run.finished && run.sim.step < targetSteps && guard < 40) {
    resyncQuickRun(run, targetSteps, input);
    guard += 1;
  }
  return run;
}

function advanceToTime(run: QuickRun, seconds: number, input: DuelInput = IDLE): QuickRun {
  const step = Math.max(0, Math.min(DUEL.maxSteps, Math.ceil(seconds * DUEL.stepHz - 1e-9)));
  return advanceToSteps(run, step, input);
}

function stageHazards(run: QuickRun, eventIndex: number, code?: QuickMechEvent['code']): DuelHazard[] {
  return run.sim.hazards.filter(
    (o) => o.q && o.q.eventIndex === eventIndex && (code === undefined || o.q.code === code),
  );
}

/** Gap rectangles between sorted wall segments. */
function wallGaps(hazards: DuelHazard[]): Array<{ centre: number; width: number }> {
  const segs = hazards.filter((o) => o.w > 0.01).sort((a, b) => a.x - b.x);
  const gaps: Array<{ centre: number; width: number }> = [];
  for (let i = 0; i < segs.length - 1; i++) {
    const left = segs[i].x + segs[i].w / 2;
    const right = segs[i + 1].x - segs[i + 1].w / 2;
    gaps.push({ centre: (left + right) / 2, width: right - left });
  }
  return gaps;
}

function injectHazard(state: DuelSimState, id: number, x: number, y: number, extra: Partial<DuelHazard> = {}): DuelHazard {
  const h: DuelHazard = {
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
  state.hazards.push(h);
  return h;
}

function seedWithFirstKind(kind: PowerKind): number {
  for (let seed = 1; seed <= 3000; seed++) {
    const st = createQuickPowerupState(seed);
    if (st.schedule[0]?.kind === kind) return seed;
  }
  throw new Error(`no seed with first token ${kind}`);
}

describe('Quick Match wiring: shared seed, separate players', () => {
  it('same seed gives identical power-up schedules, mechanic timelines and stage events', () => {
    const a = createQuickRun(SEED);
    const b = createQuickRun(SEED);
    expect(runtime(a).powerups.schedule).toEqual(runtime(b).powerups.schedule);
    expect(runtime(a).mech.timeline).toEqual(runtime(b).mech.timeline);
    expect(runtime(a).mech.timeline).toEqual(quickMechTimeline(SEED));
    expect(runtime(a).powerups.schedule).toHaveLength(30);
    expect(runtime(a).powerups.schedule[0].at).toBe(4);
    // Different seeds give different power-up schedules.
    expect(runtime(createQuickRun(SEED + 1)).powerups.schedule).not.toEqual(runtime(a).powerups.schedule);

    // Different orb paths and no power-up collection: same mechanic event at the same time.
    const left = makeSafeRun(SEED);
    const right = makeSafeRun(SEED);
    advanceToSteps(left, 3600, { axis: -1, dragTargetX: null, snap: false, speedScale: 1 });
    advanceToSteps(right, 3600, { axis: 1, dragTargetX: null, snap: false, speedScale: 1 });
    expect(left.sim.step).toBe(3600);
    expect(right.sim.step).toBe(3600);
    expect(runtime(left).mech.index).toBe(runtime(right).mech.index);
    expect(runtime(left).mech.phase).toBe(runtime(right).mech.phase);
    expect(runtime(left).mech.event?.index).toBe(runtime(right).mech.event?.index);
    expect(runtime(left).lastEventIndex).toBe(runtime(right).lastEventIndex);
    expect(runtime(left).powerups.taken).toEqual(runtime(right).powerups.taken);
    // Both views expose the same shared timeline and token schedule.
    const vLeft = duelView(left.sim, 1);
    const vRight = duelView(right.sim, 1);
    expect(vLeft.quick?.mechanics.timeline).toEqual(vRight.quick?.mechanics.timeline);
    expect(vLeft.quick?.powerups.schedule).toEqual(vRight.quick?.powerups.schedule);
  });

  it('collecting a power-up on one side leaves it for the other player', () => {
    const seed = seedWithFirstKind('double');
    const spawn = createQuickPowerupState(seed).schedule[0];
    const a = createQuickRun(seed);
    const b = createQuickRun(seed);
    runtime(a).powerups.shieldTime = 1e9;
    runtime(b).powerups.shieldTime = 1e9;
    const farX = spawn.x > 500 ? 40 : 960;
    const inputA: DuelInput = { axis: 0, dragTargetX: spawn.x, snap: true, speedScale: 1 };
    const inputB: DuelInput = { axis: 0, dragTargetX: farX, snap: true, speedScale: 1 };
    const collectTime = spawn.at + (DUEL.orbY - spawn.spawnY) / spawn.fallSpeed;

    let guard = 0;
    while (runtime(a).powerups.collected === 0 && a.sim.time < collectTime + 1.2 && guard++ < 2000) {
      stepQuickRun(a, inputA);
      inputA.snap = false;
      stepQuickRun(b, inputB);
      inputB.snap = false;
    }
    expect(runtime(a).powerups.collected).toBe(1);
    expect(runtime(a).powerups.taken[0]).toBe(true);
    expect(runtime(a).powerups.powers.double).toBeCloseTo(POWER.doubleDuration, 5);
    const collect = runtime(a).powerups.events.find((e) => e.type === 'collect');
    expect(collect).toMatchObject({ type: 'collect', index: 0, kind: 'double', source: 'touch' });
    expect(runtime(a).powerups.events.filter((e) => e.type === 'collect')).toHaveLength(1);

    // B did not collect it and still sees the same token on its own field.
    expect(runtime(b).powerups.taken[0]).toBe(false);
    expect(runtime(b).powerups.collected).toBe(0);
    expect(runtime(b).powerups.powers.double).toBe(0);
    expect(duelView(a.sim, 1).quick?.tokens.some((t) => t.index === 0)).toBe(false);
    expect(duelView(b.sim, 1).quick?.tokens.some((t) => t.index === 0)).toBe(true);

    // B can still collect the same token on its own field.
    const bInput: DuelInput = { axis: 0, dragTargetX: spawn.x, snap: true, speedScale: 1 };
    guard = 0;
    while (runtime(b).powerups.collected === 0 && guard++ < 120 && !b.finished) {
      stepQuickRun(b, bInput);
      bInput.snap = false;
    }
    expect(runtime(b).powerups.taken[0]).toBe(true);
    expect(runtime(b).powerups.collected).toBe(1);
    expect(runtime(b).powerups.powers.double).toBeCloseTo(POWER.doubleDuration, 5);
    // A's state is untouched; B can collect the same token independently.
    expect(runtime(a).powerups.taken[0]).toBe(true);
    expect(runtime(a).powerups.collected).toBe(1);
    expect(runtime(b).powerups.events.find((e) => e.type === 'collect')).toMatchObject({
      index: 0,
      kind: 'double',
    });
  });

  it('all seven power-up kinds appear in seeded schedules', () => {
    const seen = new Set<PowerKind>();
    for (let seed = 1; seed <= 200 && seen.size < QUICK_POWER_KINDS.length; seed++) {
      for (const sp of createQuickPowerupState(seed).schedule) seen.add(sp.kind);
    }
    for (const kind of QUICK_POWER_KINDS) expect(seen.has(kind)).toBe(true);
  });
});

describe('Quick Match wiring: power-up effects and timers', () => {
  it('Double Points doubles the score rate, expires, and stays under the server cap', () => {
    const seed = seedWithFirstKind('double');
    const spawn = createQuickPowerupState(seed).schedule[0];
    const a = createQuickRun(seed);
    const b = createQuickRun(seed);
    runtime(a).powerups.shieldTime = 1e9;
    runtime(b).powerups.shieldTime = 1e9;
    const inputA: DuelInput = { axis: 0, dragTargetX: spawn.x, snap: true, speedScale: 1 };
    const inputB: DuelInput = { axis: 0, dragTargetX: spawn.x > 500 ? 40 : 960, snap: true, speedScale: 1 };
    let guard = 0;
    while (runtime(a).powerups.collected === 0 && guard++ < 1500) {
      stepQuickRun(a, inputA);
      inputA.snap = false;
      stepQuickRun(b, inputB);
      inputB.snap = false;
    }
    expect(runtime(a).powerups.powers.double).toBeGreaterThan(0);
    expect(runtime(b).powerups.powers.double).toBe(0);

    // One fixed step with equal time rates: A is doubled, B is not.
    const aBefore = a.score;
    const bBefore = b.score;
    stepQuickRun(a, IDLE);
    stepQuickRun(b, IDLE);
    const deltaA = a.score - aBefore;
    const deltaB = b.score - bBefore;
    expect(deltaA).toBeCloseTo(deltaB * POWER.doubleMultiplier, 9);
    expect(quickPowerScoreMultiplier(runtime(a).powerups)).toBe(POWER.doubleMultiplier);
    expect(quickPowerScoreMultiplier(runtime(b).powerups)).toBe(1);

    // No more tokens; step past the 8 s Double window on both fields.
    runtime(a).powerups.taken.fill(true);
    runtime(b).powerups.taken.fill(true);
    advanceToSteps(a, a.sim.step + 9 * DUEL.stepHz);
    advanceToSteps(b, b.sim.step + 9 * DUEL.stepHz);
    expect(runtime(a).powerups.powers.double).toBe(0);
    expect(quickPowerScoreMultiplier(runtime(a).powerups)).toBe(1);
    const aAfter = a.score;
    const bAfter = b.score;
    stepQuickRun(a, IDLE);
    stepQuickRun(b, IDLE);
    expect(a.score - aAfter).toBeCloseTo(b.score - bAfter, 9);

    // The theoretical worst case (8 s of Double after every 10 s token) stays under the cap.
    const stepDt = DUEL.stepDt;
    const collectDelay = (DUEL.orbY - -(POWER.radius + 20)) / POWER.fallSpeed;
    let worst = 0;
    for (let i = 1; i <= DUEL.maxSteps; i++) {
      const t = i / DUEL.stepHz;
      let doubled = false;
      for (let k = 0; k < 30; k++) {
        const collectAt = 4 + 10 * k + collectDelay;
        if (t >= collectAt && t < Math.min(300, collectAt + POWER.doubleDuration)) {
          doubled = true;
          break;
        }
      }
      worst += (quickScoreRateAt(t) * stepDt) * (doubled ? POWER.doubleMultiplier : 1);
    }
    expect(Math.floor(worst)).toBeLessThanOrEqual(maxScoreAt(300_000));
    expect(quickScoreForTime(300_000)).toBeLessThanOrEqual(maxScoreAt(300_000));
    expect(quickScoreForTime(300_000)).toBe(12212);
  });

  it('Slow, Freeze, Ghost, shield smash and grace work on the local field only', () => {
    // Slow: hazards move at 60% speed.
    const normal = makeSafeRun(SEED);
    const slow = makeSafeRun(SEED);
    runtime(slow).powerups.powers.slow = POWER.slowDuration;
    advanceToSteps(normal, 60);
    advanceToSteps(slow, 60);
    const nHaz = normal.sim.hazards.find((o) => !o.q);
    const sHaz = slow.sim.hazards.find((o) => !o.q);
    expect(nHaz).toBeDefined();
    expect(sHaz).toBeDefined();
    const nSpawnY = -nHaz!.h / 2 - 24;
    const sSpawnY = -sHaz!.h / 2 - 24;
    expect(nHaz!.y).toBeGreaterThan(nSpawnY);
    const ratio = (sHaz!.y - sSpawnY) / (nHaz!.y - nSpawnY);
    expect(ratio).toBeCloseTo(POWER.slowFactor, 2);
    expect(normal.sim.hazards.length).toBeGreaterThan(0);
    expect(slow.sim.hazards.length).toBeGreaterThan(0);

    // Freeze: hazards stop in place, then move again after 2.5 s.
    const frozen = createQuickRun(SEED);
    runtime(frozen).powerups.taken.fill(true);
    runtime(frozen).powerups.shieldTime = 1e9;
    runtime(frozen).powerups.powers.freeze = POWER.freezeDuration;
    advanceToSteps(frozen, 54);
    const before = frozen.sim.hazards.map((o) => ({ id: o.id, x: o.x, y: o.y }));
    expect(before.length).toBeGreaterThan(0);
    advanceToSteps(frozen, 60);
    for (const snap of before) {
      const now = frozen.sim.hazards.find((o) => o.id === snap.id);
      if (now) {
        expect(now.x).toBeCloseTo(snap.x, 9);
        expect(now.y).toBeCloseTo(snap.y, 9);
      }
    }
    expect(runtime(frozen).powerups.powers.freeze).toBeGreaterThan(0);
    advanceToSteps(frozen, Math.ceil((POWER.freezeDuration + 0.2) * DUEL.stepHz));
    expect(runtime(frozen).powerups.powers.freeze).toBe(0);
    const thawed = frozen.sim.hazards.find((o) => before.some((b) => b.id === o.id));
    expect(thawed).toBeDefined();
    const old = before.find((b) => b.id === thawed!.id)!;
    expect(thawed!.y).toBeGreaterThan(old.y);

    // Ghost: the same overlapping hazard kills B but passes through A.
    const ghostA = createQuickRun(SEED);
    const ghostB = createQuickRun(SEED);
    runtime(ghostA).powerups.powers.ghost = POWER.ghostDuration;
    const hA = injectHazard(ghostA.sim, 9001, ghostA.sim.player.x, DUEL.orbY);
    const hB = injectHazard(ghostB.sim, 9002, ghostB.sim.player.x, DUEL.orbY);
    stepQuickRun(ghostA, IDLE);
    stepQuickRun(ghostB, IDLE);
    expect(ghostA.sim.mode).toBe('running');
    expect(ghostA.sim.player.alive).toBe(true);
    expect(ghostA.sim.hazards.some((o) => o.id === hA.id)).toBe(true);
    expect(ghostB.sim.mode).toBe('dead');
    expect(ghostB.sim.player.alive).toBe(false);

    // Shield smash: A removes the local hazard, gains grace and survives; B dies.
    const shieldA = createQuickRun(SEED);
    const shieldB = createQuickRun(SEED);
    runtime(shieldA).powerups.shieldTime = SHIELD.duration;
    runtime(shieldA).powerups.shieldCharges = 0;
    const sA = injectHazard(shieldA.sim, 9003, shieldA.sim.player.x, DUEL.orbY);
    injectHazard(shieldB.sim, 9004, shieldB.sim.player.x, DUEL.orbY);
    stepQuickRun(shieldA, IDLE);
    stepQuickRun(shieldB, IDLE);
    expect(shieldA.sim.mode).toBe('running');
    expect(shieldA.sim.hazards.some((o) => o.id === sA.id)).toBe(false);
    expect(runtime(shieldA).powerups.graceTime).toBeGreaterThan(0);
    expect(runtime(shieldA).powerups.shieldTime).toBeGreaterThan(0);
    expect(shieldB.sim.mode).toBe('dead');

    // Grace: with the shield gone, a hazard passes through during grace.
    runtime(shieldA).powerups.shieldTime = 0;
    runtime(shieldA).powerups.graceTime = 0.5;
    const gHaz = injectHazard(shieldA.sim, 9005, shieldA.sim.player.x, DUEL.orbY);
    stepQuickRun(shieldA, IDLE);
    expect(shieldA.sim.mode).toBe('running');
    expect(shieldA.sim.hazards.some((o) => o.id === gHaz.id)).toBe(true);
  });

  it('Bomb clears only the local field and Aegis starts the shield', () => {
    // Bomb is handled from the collect event of the local power-up state.
    const bombSeed = seedWithFirstKind('bomb');
    const spawn = createQuickPowerupState(bombSeed).schedule[0];
    const a = createQuickRun(bombSeed);
    const b = createQuickRun(bombSeed);
    runtime(a).powerups.shieldTime = 1e9;
    runtime(b).powerups.shieldTime = 1e9;
    const keepA = injectHazard(a.sim, 9101, 100, 350, { vy: 0 });
    const keepB = injectHazard(b.sim, 9102, 100, 350, { vy: 0 });
    a.sim.spawnTimer = 9999;
    b.sim.spawnTimer = 9999;
    const inputA: DuelInput = { axis: 0, dragTargetX: spawn.x, snap: true, speedScale: 1 };
    const inputB: DuelInput = { axis: 0, dragTargetX: spawn.x > 500 ? 40 : 960, snap: true, speedScale: 1 };
    let guard = 0;
    while (runtime(a).powerups.collected === 0 && guard++ < 2000 && !a.finished) {
      stepQuickRun(a, inputA);
      inputA.snap = false;
      stepQuickRun(b, inputB);
      inputB.snap = false;
    }
    expect(runtime(a).powerups.collected).toBe(1);
    expect(runtime(a).powerups.events.find((e) => e.type === 'collect')?.kind).toBe('bomb');
    expect(a.sim.hazards.some((o) => o.id === keepA.id)).toBe(false);
    expect(a.sim.hazards).toHaveLength(0);
    expect(b.sim.hazards.some((o) => o.id === keepB.id)).toBe(true);
    expect(runtime(b).powerups.collected).toBe(0);

    // Aegis wiring: collecting the token sets the full shield and one extra charge.
    const aegisSeed = seedWithFirstKind('aegis');
    const aegisSpawn = createQuickPowerupState(aegisSeed).schedule[0];
    const c = createQuickRun(aegisSeed);
    runtime(c).powerups.shieldTime = 1e9;
    c.sim.spawnTimer = 9999;
    const inputC: DuelInput = { axis: 0, dragTargetX: aegisSpawn.x, snap: true, speedScale: 1 };
    guard = 0;
    while (runtime(c).powerups.collected === 0 && guard++ < 2000 && !c.finished) {
      stepQuickRun(c, inputC);
      inputC.snap = false;
    }
    expect(runtime(c).powerups.collected).toBe(1);
    expect(runtime(c).powerups.events.find((e) => e.type === 'collect')?.kind).toBe('aegis');
    expect(runtime(c).powerups.shieldTime).toBeCloseTo(SHIELD.duration, 5);
    expect(runtime(c).powerups.shieldCharges).toBe(POWER.aegisCharges);
  });
});

describe('Quick Match wiring: stage mechanics', () => {
  it('every campaign mechanic changes the hazard state correctly', () => {
    const timeline = quickMechTimeline(SEED);
    const advance = (run: QuickRun, event: QuickMechEvent, elapsed: number) => {
      const target = Math.ceil((event.at + elapsed) * DUEL.stepHz - 1e-9);
      return advanceToSteps(run, target);
    };

    for (const code of QUICK_MECH_CODES) {
      const event = timeline.find((e) => e.code === code);
      expect(event, code).toBeDefined();
      if (!event) continue;
      const run = makeSafeRun(SEED);

      if (code === 'HM') {
        const home = advance(run, event, 0.02);
        let hs = stageHazards(home, event.index, code);
        expect(hs, code).toHaveLength(1);
        const startX = hs[0].x;
        const startY = hs[0].y;
        const targetX = startX > 500 ? 100 : 900;
        home.sim.player.x = targetX;
        advance(home, event, 0.5);
        hs = stageHazards(home, event.index, code);
        expect(Math.abs(targetX - hs[0].x), code).toBeLessThan(Math.abs(targetX - startX));
        expect(hs[0].y, code).toBeGreaterThan(startY);
        expect(hs[0].w, code).toBe(MECH.homing.w);
        continue;
      }

      advance(run, event, 0.05);
      let hs = stageHazards(run, event.index, code);

      switch (code) {
        case 'SG': {
          expect(hs, code).toHaveLength(1);
          expect(hs[0].w, code).toBe(64);
          expect(hs[0].h, code).toBe(44);
          const y0 = hs[0].y;
          advance(run, event, 0.25);
          expect(hs[0].y, code).toBeGreaterThan(y0);
          break;
        }
        case 'PR': {
          expect(hs, code).toHaveLength(2);
          const sorted = hs.slice().sort((a, b) => a.x - b.x);
          const gap = sorted[1].x - sorted[1].w / 2 - (sorted[0].x + sorted[0].w / 2);
          expect(gap, code).toBeCloseTo(280, 5);
          const y0 = hs[0].y;
          advance(run, event, 0.3);
          expect(hs[0].y, code).toBeGreaterThan(y0);
          break;
        }
        case 'WG': {
          expect(hs, code).toHaveLength(2);
          const gaps = wallGaps(hs);
          expect(gaps, code).toHaveLength(1);
          expect(gaps[0].width, code).toBeCloseTo(280, 5);
          break;
        }
        case 'MG': {
          expect(hs, code).toHaveLength(2);
          const g0 = wallGaps(hs)[0];
          const lo = event.gap / 2 + 120;
          const hi = QUICK_MECH.fieldW - event.gap / 2 - 120;
          expect(g0.width, code).toBeCloseTo(280, 5);
          expect(g0.centre, code).toBeGreaterThanOrEqual(lo - 1);
          expect(g0.centre, code).toBeLessThanOrEqual(hi + 1);
          advance(run, event, 0.7);
          const g1 = wallGaps(hs)[0];
          expect(g1.width, code).toBeCloseTo(280, 5);
          expect(Math.abs(g1.centre - g0.centre), code).toBeGreaterThan(20);
          expect(g1.centre, code).toBeGreaterThanOrEqual(lo - 1);
          expect(g1.centre, code).toBeLessThanOrEqual(hi + 1);
          break;
        }
        case 'BN': {
          expect(hs, code).toHaveLength(1);
          const firstSpeed = event.speed;
          const startY = -event.height / 2 - 24;
          const t1 = (MECH.bouncer.bottom - startY) / firstSpeed;
          const y0 = hs[0].y;
          advance(run, event, 0.3);
          expect(hs[0].y, code).toBeGreaterThan(y0);
          advance(run, event, t1 + 0.03);
          expect(hs[0].y, code).toBeCloseTo(MECH.bouncer.bottom, 1);
          advance(run, event, t1 + MECH.bouncer.pause1 + MECH.bouncer.riseTime / 2);
          expect(hs[0].y, code).toBeLessThan(MECH.bouncer.bottom);
          expect(hs[0].y, code).toBeGreaterThan(MECH.bouncer.top);
          expect(hs[0].y, code).toBeGreaterThanOrEqual(MECH.bouncer.top);
          break;
        }
        case 'FS': {
          advance(run, event, event.spacing * (event.count - 1) + 0.1);
          hs = stageHazards(run, event.index, code);
          expect(hs, code).toHaveLength(4);
          const ys = hs.map((o) => o.y).sort((a, b) => a - b);
          for (const o of hs) expect(o.x, code).toBeCloseTo(event.x, 6);
          for (let i = 1; i < ys.length; i++) expect(ys[i], code).toBeGreaterThan(ys[i - 1]);
          break;
        }
        case 'DS': {
          advance(run, event, event.spacing * (event.count - 1) + 0.1);
          hs = stageHazards(run, event.index, code);
          expect(hs, code).toHaveLength(5);
          for (const o of hs) expect(o.vx, code).toBe(event.dir * event.lateral);
          expect(hs.some((o) => Math.abs(o.x - event.x) > 1), code).toBe(true);
          const x0 = hs[0].x;
          advance(run, event, event.spacing * (event.count - 1) + 0.3);
          expect(hs[0].x, code).not.toBeCloseTo(x0, 2);
          break;
        }
        case 'CO':
        case 'CC': {
          expect(hs, code).toHaveLength(4);
          const left = hs.filter((o) => o.x < event.x);
          const right = hs.filter((o) => o.x > event.x);
          expect(left, code).toHaveLength(2);
          expect(right, code).toHaveLength(2);
          const leftEdge = Math.max(...left.map((o) => o.x + o.w / 2));
          const rightEdge = Math.min(...right.map((o) => o.x - o.w / 2));
          expect(rightEdge - leftEdge, code).toBeCloseTo(event.gap, 4);
          break;
        }
        case 'ST': {
          expect(hs, code).toHaveLength(2);
          const early = wallGaps(hs)[0].width;
          expect(early, code).toBeGreaterThan(295);
          const trigger = (150 + 46) / event.speed;
          advance(run, event, trigger + 1.25);
          const late = wallGaps(hs)[0].width;
          expect(late, code).toBeGreaterThanOrEqual(229.5);
          expect(late, code).toBeLessThanOrEqual(230.5);
          expect(late, code).toBeLessThan(early);
          break;
        }
        case 'CG': {
          expect(hs, code).toHaveLength(3);
          const early = wallGaps(hs).map((g) => g.width);
          expect(early, code).toHaveLength(2);
          expect(Math.max(...early), code).toBeCloseTo(280, 4);
          expect(Math.min(...early), code).toBeCloseTo(260, 4);
          const trigger = (150 + 46) / event.speed;
          advance(run, event, trigger + 1.25);
          const late = wallGaps(hs).map((g) => g.width);
          expect(late.some((w) => Math.abs(w - 280) < 1), code).toBe(true);
          expect(Math.min(...late), code).toBeLessThan(10);
          break;
        }
        case 'DR': {
          expect(hs, code).toHaveLength(2);
          const g0 = wallGaps(hs)[0];
          expect(g0.width, code).toBeCloseTo(280, 5);
          expect(g0.centre, code).toBeGreaterThanOrEqual(250);
          expect(g0.centre, code).toBeLessThanOrEqual(750);
          advance(run, event, 0.6);
          const g1 = wallGaps(hs)[0];
          expect(g1.width, code).toBeCloseTo(280, 5);
          expect(g1.centre, code).not.toBeCloseTo(g0.centre, 2);
          expect(g1.centre, code).toBeGreaterThanOrEqual(250);
          expect(g1.centre, code).toBeLessThanOrEqual(750);
          break;
        }
        case 'LS': {
          expect(hs, code).toHaveLength(1);
          expect(hs[0].w, code).toBe(MECH.laser.width);
          expect(hs[0].h, code).toBeGreaterThanOrEqual(1000);
          const x0 = hs[0].x;
          advance(run, event, 0.8);
          const x1 = hs[0].x;
          expect(x1 - x0, code).not.toBeCloseTo(0, 2);
          advance(run, event, 1.6);
          const x2 = hs[0].x;
          if (event.dir > 0) {
            expect(x2, code).toBeGreaterThan(x1);
          } else {
            expect(x2, code).toBeLessThan(x1);
          }
          expect(hs[0].x, code).toBeGreaterThanOrEqual(0);
          expect(hs[0].x, code).toBeLessThanOrEqual(QUICK_MECH.fieldW);
          break;
        }
        case 'SP': {
          expect(hs, code).toHaveLength(2);
          expect(hs[0].x, code).toBeCloseTo(hs[1].x, 5);
          const startY = -event.height / 2 - 24;
          const trigger = (event.splitY - startY) / (event.speed * event.speedScale);
          advance(run, event, trigger + MECH.splitter.splitTime + 0.15);
          expect(hs, code).toHaveLength(2);
          const sorted = hs.slice().sort((a, b) => a.x - b.x);
          const gap = sorted[1].x - sorted[1].w / 2 - (sorted[0].x + sorted[0].w / 2);
          expect(gap, code).toBeCloseTo(QUICK_MECH.minGap, 1);
          expect(sorted[0].w, code).toBeCloseTo(MECH.splitter.childW, 1);
          expect(sorted[1].w, code).toBeCloseTo(MECH.splitter.childW, 1);
          expect(sorted[0].x, code).toBeLessThan(event.x);
          expect(sorted[1].x, code).toBeGreaterThan(event.x);
          break;
        }
        case 'FN': {
          expect(hs, code).toHaveLength(1);
          expect(hs[0].x, code).toBeCloseTo(event.x, 6);
          const p0 = hs[0].phase;
          advance(run, event, 0.5);
          expect(hs[0].phase, code).toBeGreaterThan(p0);
          expect(hs[0].phase, code).toBeCloseTo(
            quickMechFanAngle(event, Math.max(0, run.sim.time - event.at)),
            1,
          );
          break;
        }
        case 'MF': {
          const early = wallGaps(hs);
          expect(early.length, code).toBeGreaterThanOrEqual(1);
          for (const g of early) {
            expect([QUICK_MECH.minGap, QUICK_MECH.minDoubleGap]).toContain(Math.round(g.width));
          }
          const centres = early.map((g) => g.centre).sort((a, b) => a - b);
          const flipStart = (MECH.mirror.flipY + 46) / event.speed;
          advance(run, event, flipStart + MECH.mirror.flipTime + 0.15);
          const late = wallGaps(hs);
          expect(late.length, code).toBe(early.length);
          const lateCentres = late.map((g) => g.centre).sort((a, b) => a - b);
          const expected = centres.map((c) => QUICK_MECH.fieldW - c).sort((a, b) => a - b);
          for (let i = 0; i < expected.length; i++) {
            expect(lateCentres[i], code).toBeCloseTo(expected[i], 1);
          }
          for (const g of late) expect(g.width, code).toBeGreaterThanOrEqual(QUICK_MECH.minDoubleGap);
          break;
        }
        case 'SZ': {
          expect(hs, code).toHaveLength(1);
          expect(hs[0].w, code).toBe(MECH.zone.width);
          expect(hs[0].h, code).toBe(0);
          expect(runtime(run).mech.modifiers.zoneActive, code).toBe(true);
          expect(quickMechSpeedFactorAt(runtime(run).mech, event.x), code).toBe(MECH.zone.factor);
          // A falling hazard inside the lane moves 1.35x faster than one outside it.
          const outsideX = event.x < 500 ? 900 : 100;
          const inside = injectHazard(run.sim, 9201, event.x, 300, { vy: 100 });
          const outside = injectHazard(run.sim, 9202, outsideX, 300, { vy: 100 });
          const yIn = inside.y;
          const yOut = outside.y;
          stepQuickRun(run, IDLE);
          const dyIn = inside.y - yIn;
          const dyOut = outside.y - yOut;
          expect(dyIn, code).toBeGreaterThan(dyOut);
          expect(dyIn / dyOut, code).toBeCloseTo(MECH.zone.factor, 3);
          break;
        }
      }
    }
  });

  it('Slow and Freeze scale stage geometry on one field only via the helpers', () => {
    const timeline = quickMechTimeline(SEED);
    const event = timeline.find((e) => e.code === 'MG');
    expect(event).toBeDefined();
    if (!event) return;
    const target = Math.ceil((event.at + 0.8) * DUEL.stepHz - 1e-9);

    const normal = makeSafeRun(SEED);
    advanceToSteps(normal, target);
    const slowed = makeSafeRun(SEED);
    runtime(slowed).powerups.powers.slow = 1e9;
    advanceToSteps(slowed, target);
    const frozen = makeSafeRun(SEED);
    runtime(frozen).powerups.powers.freeze = 1e9;
    advanceToSteps(frozen, target);

    const nHaz = stageHazards(normal, event.index, 'MG');
    const sHaz = stageHazards(slowed, event.index, 'MG');
    const fHaz = stageHazards(frozen, event.index, 'MG');
    expect(nHaz.length, 'normal').toBe(2);
    expect(sHaz.length, 'slow').toBe(2);
    expect(fHaz.length, 'freeze').toBe(2);

    const nElapsed = nHaz[0].q!.elapsed;
    const sElapsed = sHaz[0].q!.elapsed;
    const fElapsed = fHaz[0].q!.elapsed;
    expect(nElapsed).toBeGreaterThan(0.7);
    expect(sElapsed).toBeCloseTo(nElapsed * POWER.slowFactor, 1);
    expect(fElapsed).toBe(0);

    const nGap = wallGaps(nHaz)[0];
    const sGap = wallGaps(sHaz)[0];
    const fGap = wallGaps(fHaz)[0];
    expect(nGap.centre).toBeCloseTo(quickMechGapCentre(event, nElapsed), 4);
    expect(sGap.centre).toBeCloseTo(quickMechGapCentre(event, sElapsed), 4);
    expect(fGap.centre).toBeCloseTo(event.x, 4);
    expect(Math.abs(nGap.centre - event.x)).toBeGreaterThan(Math.abs(sGap.centre - event.x));
    expect(nHaz[0].y).toBeGreaterThan(sHaz[0].y);
    expect(sHaz[0].y).toBeGreaterThan(fHaz[0].y);

    // Unfreezing resumes motion with the same helper geometry.
    const frozenY = fHaz[0].y;
    runtime(frozen).powerups.powers.freeze = 0;
    advanceToSteps(frozen, target + Math.ceil(0.25 * DUEL.stepHz));
    const fNow = stageHazards(frozen, event.index, 'MG');
    expect(fNow).toHaveLength(2);
    expect(fNow[0].q!.elapsed).toBeGreaterThan(0.2);
    expect(fNow[0].y).toBeGreaterThan(frozenY);
    expect(wallGaps(fNow)[0].centre).toBeCloseTo(quickMechGapCentre(event, fNow[0].q!.elapsed), 4);
  });

  it('wired stage waves keep the 7-hazard cap and never skip a stage warning', () => {
    const run = makeSafeRun(SEED);
    const quick = runtime(run);
    const timeline = quick.mech.timeline;
    let maxHazards = 0;
    let lastWarningEvent = -1;
    let lastPhase: string = 'idle';
    let sawDeep = false;
    while (!run.finished && run.sim.step < DUEL.maxSteps) {
      stepQuickRun(run, IDLE);
      if (run.sim.hazards.length > maxHazards) maxHazards = run.sim.hazards.length;
      const mech = quick.mech;
      if (mech.phase === 'warning' && mech.event && mech.event.index !== lastWarningEvent) {
        lastWarningEvent = mech.event.index;
        // Warning starts before the mechanic acts.
        expect(mech.warning).toBe(true);
        expect(mech.active).toBe(false);
        expect(mech.warnRemaining).toBeGreaterThan(0);
        expect(mech.event.warningLead).toBeGreaterThanOrEqual(QUICK_MECH.minWarning);
      }
      if (mech.phase === 'active' && lastPhase === 'warning' && mech.event) {
        expect(mech.started).toBe(true);
      }
      lastPhase = mech.phase;
      if (mech.event && mech.event.tier === 'deep') sawDeep = true;
    }
    expect(run.finished).toBe(true);
    expect(run.reason).toBe('max');
    expect(maxHazards).toBeLessThanOrEqual(DIFFICULTY.maxHazards);
    expect(lastWarningEvent).toBe(timeline.length - 1);
    expect(quick.lastEventIndex).toBe(timeline.length - 1);
    expect(sawDeep).toBe(true);
  });
});

describe('Quick Match wiring: cap, resync and boundaries', () => {
  it('does not crash at 0 s or 300 s and reaches the exact cap', () => {
    const run = createQuickRun(SEED);
    const quick = runtime(run);
    expect(run.sim.step).toBe(0);
    expect(run.sim.time).toBe(0);
    expect(run.finished).toBe(false);
    expect(quickRunTMs(run)).toBe(0);
    expect(quickRunScore(run)).toBe(0);
    expect(quick.mech.phase).toBe('idle');
    expect(duelView(run.sim, 1).quick?.tokens).toEqual([]);
    expect(() => resyncQuickRun(run, 0, IDLE)).not.toThrow();
    expect(run.sim.step).toBe(0);
    expect(() => stepQuickRun(run, IDLE)).not.toThrow();
    expect(run.sim.step).toBe(1);
    expect(run.sim.mode).toBe('running');

    // Safe full round with no token pickups.
    const full = makeSafeRun(SEED);
    advanceToSteps(full, DUEL.maxSteps);
    expect(full.finished).toBe(true);
    expect(full.reason).toBe('max');
    expect(full.sim.mode).toBe('max');
    expect(full.sim.step).toBe(DUEL.maxSteps);
    expect(full.sim.time).toBe(300);
    expect(full.sim.centis).toBe(DUEL.maxCentis);
    expect(quickRunTMs(full)).toBe(300_000);
    expect(quickRunScore(full)).toBe(12212);
    expect(quickRunScore(full)).toBeLessThanOrEqual(maxScoreAt(300_000));
    const snapshot = duelSnapshot(full.sim);
    expect(() => stepQuickRun(full, IDLE)).not.toThrow();
    expect(duelSnapshot(full.sim)).toEqual(snapshot);
    expect(() => duelView(full.sim, 1)).not.toThrow();
  });

  it('resync replays all steps so a reconnect misses no power-up or mechanic event', () => {
    const continuous = makeSafeRun(SEED);
    advanceToSteps(continuous, 6600); // 110 s: power-ups and several stage waves

    const resumed = makeSafeRun(SEED);
    resyncQuickRun(resumed, 6600, IDLE);
    expect(resumed.sim.step).toBe(6600);
    expect(resumed.sim.time).toBeCloseTo(continuous.sim.time, 9);
    expect(resumed.score).toBeCloseTo(continuous.score, 9);
    expect(runtime(resumed).powerups.schedule).toEqual(runtime(continuous).powerups.schedule);
    expect(runtime(resumed).powerups.taken).toEqual(runtime(continuous).powerups.taken);
    expect(runtime(resumed).mech.index).toBe(runtime(continuous).mech.index);
    expect(runtime(resumed).mech.phase).toBe(runtime(continuous).mech.phase);
    expect(runtime(resumed).lastEventIndex).toBe(runtime(continuous).lastEventIndex);
    expect(duelSnapshot(resumed.sim)).toEqual(duelSnapshot(continuous.sim));

    // A bounded call (used by the UI loop) catches up in chunks without skipping events.
    const chunked = makeSafeRun(SEED);
    let guard = 0;
    while (chunked.sim.step < 6600 && guard++ < 10) resyncQuickRun(chunked, 6600, IDLE, 2000);
    expect(chunked.sim.step).toBe(6600);
    expect(duelSnapshot(chunked.sim)).toEqual(duelSnapshot(continuous.sim));
    expect(runtime(chunked).mech.index).toBe(runtime(continuous).mech.index);
    // Bad resync targets are safe no-ops.
    expect(() => resyncQuickRun(chunked, NaN, IDLE)).not.toThrow();
    expect(chunked.sim.step).toBe(6600);
    expect(() => resyncQuickRun(chunked, -100, IDLE)).not.toThrow();
    expect(chunked.sim.step).toBe(6600);
  });

  it('normal duel state stays untouched (no quick runtime by default)', () => {
    const run = createQuickRun(SEED);
    expect(run.sim.quick).not.toBeNull();
    const view = duelView(run.sim, 1);
    expect(view.quick).toBeDefined();
    expect(view.quick?.powerups).toBe(runtime(run).powerups);
    expect(view.quick?.mechanics).toBe(runtime(run).mech);
    // Legacy duel constructor path has no quick runtime.
    const legacy = createDuelState(SEED);
    expect(legacy.quick).toBeNull();
    expect(duelView(legacy, 1).quick).toBeUndefined();
  });
});
