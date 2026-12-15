import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { DIFFICULTY } from '../src/game/config';
import { MECH, wallSegments } from '../src/game/mechanics';
import {
  DEEP_MECHANIC_TIMES,
  INFINITE_INTRO,
  INFINITE_PHASE_SECONDS,
  INFINITE_POOL,
  INFINITE_SURGE_CALM,
  INFINITE_SURGE_WINDOW,
  buildInfiniteSchedule,
  infinitePhaseIndexAt,
  infiniteUnlockAt,
  intervalFor,
  speedFor,
} from '../src/game/spawner';

const POOL_BITS = (1 << INFINITE_POOL.length) - 1;

function scheduleSignature(seed: number): string {
  const schedule = buildInfiniteSchedule(seed, 2400);
  return schedule.phases
    .map((phase) => `${phase.name}:${phase.order.join(',')}:${phase.entries.map((e) => `${e.wave}/${e.t}/${e.code}`).join('|')}`)
    .join(';');
}

interface SimResult {
  mask: number;
  maxHazards: number;
  minWallGap: number;
  minDoubleGap: number;
  maxWallSegments: number;
  sawLaser: boolean;
  sawFan: boolean;
  sawZone: boolean;
  sawMirror: boolean;
  warningViolation: boolean;
  gapViolation: boolean;
  offscreenViolation: boolean;
  surges: number;
  lastPhaseName: string;
}

/** Deterministic PRNG so engine filler spawns do not make this fairness check flaky. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulateInfinite(seed: number, seconds: number, width = 1000): SimResult {
  const restoreRandom = Math.random;
  Math.random = seededRandom(1);
  try {
  const engine = new GameEngine({ infiniteSeed: seed });
  engine.reset({ width, height: 1000, bottomOffset: 150 });
  engine.debugGod();
  const dt = 1 / 30;
  const steps = Math.ceil(seconds / dt);
  const result: SimResult = {
    mask: 0,
    maxHazards: 0,
    minWallGap: Infinity,
    minDoubleGap: Infinity,
    maxWallSegments: 0,
    sawLaser: false,
    sawFan: false,
    sawZone: false,
    sawMirror: false,
    warningViolation: false,
    gapViolation: false,
    offscreenViolation: false,
    surges: 0,
    lastPhaseName: '',
  };
  let lastSurgeBanner = '';
  let events = 0;
  engine.update(0, { axis: 0, dragTargetX: null, snap: false });
  for (let i = 0; i < steps; i++) {
    engine.update(dt, { axis: 0, dragTargetX: null, snap: false });
    const hazards = engine.obstacles.length + engine.mechs.hazardCost();
    if (hazards > result.maxHazards) result.maxHazards = hazards;
    if (engine.infinitePoolMask !== result.mask) result.mask = engine.infinitePoolMask;

    for (const o of engine.obstacles) {
      // Early drifting wall slabs leave the field by design (bounce:false).
      if (o.free && (o.x < -40 || o.x > width + 40)) result.offscreenViolation = true;
    }
    for (const w of engine.mechs.walls) {
      const segs = wallSegments(w, width);
      if (segs.length > result.maxWallSegments) result.maxWallSegments = segs.length;
      for (let gi = 0; gi < w.gaps.length; gi++) {
        const g = w.gaps[gi];
        if (w.kind === 'CG' && w.closeIndex === gi) continue; // closing gap shrinks by design
        if (w.kind === 'DG') {
          if (g.width < 220) result.gapViolation = true;
          if (g.width < result.minDoubleGap) result.minDoubleGap = g.width;
        } else {
          if (g.width < 230) result.gapViolation = true;
          if (g.width < result.minWallGap) result.minWallGap = g.width;
        }
        if (g.centre - g.width / 2 < -1 || g.centre + g.width / 2 > width + 1) result.gapViolation = true;
      }
      if (w.kind === 'MF') {
        result.sawMirror = true;
        if (w.flipDelay < 0.6) result.warningViolation = true;
      }
      if (w.kind === 'ST' && w.triggerDur < 0.6) result.warningViolation = true;
      if (w.kind === 'CG' && w.triggerDur < 0.6) result.warningViolation = true;
    }
    for (const l of engine.mechs.lasers) {
      result.sawLaser = true;
      if (l.warnDur < 0.6) result.warningViolation = true;
    }
    for (const f of engine.mechs.fans) {
      result.sawFan = true;
      if (f.warnDur < 0.6) result.warningViolation = true;
    }
    for (const z of engine.mechs.zones) {
      result.sawZone = true;
      if (z.warnDur < 0.6) result.warningViolation = true;
    }
    if (engine.banner !== lastSurgeBanner) {
      lastSurgeBanner = engine.banner;
      if (engine.banner === 'GAUNTLET SURGE') {
        result.surges++;
        events++;
      }
    }
  }
  result.lastPhaseName = engine.banner + ':' + events;
  return result;
  } finally {
    Math.random = restoreRandom;
  }
}

describe('Infinite mechanic schedule', () => {
  it('covers the full 19-code campaign pool across a long run', () => {
    expect(INFINITE_POOL).toHaveLength(19);
    expect(new Set(INFINITE_POOL).size).toBe(19);
    expect(new Set(INFINITE_POOL)).toEqual(
      new Set(['SG', 'PR', 'WG', 'FS', 'CO', 'ST', 'DG', 'DR', 'DS', 'CC', 'MG', 'BN', 'LS', 'SP', 'CG', 'HM', 'FN', 'MF', 'SZ']),
    );

    // Pure schedule: every code appears in the later mix orders.
    const schedule = buildInfiniteSchedule(424242, 1600);
    const scheduled = new Set<string>();
    for (const phase of schedule.phases) {
      if (phase.start < DIFFICULTY.deepStart) continue;
      for (const code of phase.order) scheduled.add(code);
    }
    for (const code of INFINITE_POOL) expect(scheduled.has(code), `schedule includes ${code}`).toBe(true);

    // Runtime: a long seeded run actually spawns every code in the pool.
    const sim = simulateInfinite(424242, 780, 1000);
    expect(sim.mask).toBe(POOL_BITS);
    expect(sim.sawLaser).toBe(true);
    expect(sim.sawFan).toBe(true);
    expect(sim.sawZone).toBe(true);
    expect(sim.sawMirror).toBe(true);
    expect(sim.surges).toBeGreaterThan(0);
  });

  it('starts one new mechanic at a time in the intro and keeps the old 7 times', () => {
    const starts = INFINITE_INTRO.map((entry) => entry.at);
    expect(new Set(starts).size).toBe(starts.length);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(INFINITE_INTRO[0].at).toBe(DIFFICULTY.deepStart);
    // The original DEEP REDLINE order is kept unchanged.
    expect(DEEP_MECHANIC_TIMES.slice(0, 7)).toEqual([
      { at: 240, code: 'BN' },
      { at: 290, code: 'LS' },
      { at: 340, code: 'SP' },
      { at: 390, code: 'HM' },
      { at: 440, code: 'FN' },
      { at: 490, code: 'MF' },
      { at: 540, code: 'SZ' },
    ]);
    // Every deep mechanic has its own start time and gap to the next.
    const mechanicStarts = INFINITE_INTRO.filter((entry) => entry.mechanic).map((entry) => entry.at);
    expect(new Set(mechanicStarts).size).toBe(mechanicStarts.length);
    for (let i = 1; i < INFINITE_INTRO.length; i++) {
      expect(INFINITE_INTRO[i].at - INFINITE_INTRO[i - 1].at).toBeGreaterThanOrEqual(30);
    }
    expect(INFINITE_INTRO.find((entry) => entry.code === 'MG')?.at).toBe(590);
    expect(INFINITE_INTRO.find((entry) => entry.code === 'CG')?.at).toBe(640);
    expect(INFINITE_INTRO.find((entry) => entry.code === 'CC')?.at).toBe(690);
  });

  it('holds every fairness limit in the schedule and in a long run', () => {
    expect(DIFFICULTY.maxHazards).toBe(7);
    expect(MECH.laser.warn).toBeGreaterThanOrEqual(0.6);
    expect(MECH.fan.warn).toBeGreaterThanOrEqual(0.6);
    expect(MECH.zone.warn).toBeGreaterThanOrEqual(0.6);
    expect(MECH.mirror.preview).toBeGreaterThanOrEqual(0.6);

    const schedule = buildInfiniteSchedule(0xabc123, 2000);
    let previousEnd = 0;
    for (const phase of schedule.phases) {
      expect(phase.start).toBe(previousEnd);
      expect(phase.end - phase.start).toBe(phase.index === 0 ? DIFFICULTY.deepStart : INFINITE_PHASE_SECONDS);
      previousEnd = phase.end;
      for (const code of phase.order) expect(INFINITE_POOL).toContain(code);
      if (phase.kind === 'surge') {
        expect(phase.entries).toHaveLength(9);
        expect(new Set(phase.entries.map((e) => e.wave))).toEqual(new Set([1, 2, 3]));
        let prevT = -1;
        for (const e of phase.entries) {
          expect(e.t).toBeGreaterThan(prevT);
          prevT = e.t;
          expect(e.t).toBeLessThan(INFINITE_SURGE_WINDOW);
          expect(infiniteUnlockAt(e.code)).toBeLessThanOrEqual(phase.start);
        }
        expect(phase.entries[phase.entries.length - 1].t).toBeLessThanOrEqual(INFINITE_SURGE_WINDOW - 2);
      }
    }
    expect(INFINITE_SURGE_CALM).toBeGreaterThanOrEqual(2);

    // Runtime fairness on portrait iPad (750), campaign width (1000) and landscape iPad (1333).
    for (const width of [750, 1000, 1333]) {
      const sim = simulateInfinite(0xabc123, 780, width);
      expect(sim.maxHazards, `max hazards at width ${width}`).toBeLessThanOrEqual(7);
      expect(sim.gapViolation, `gap violation at width ${width}`).toBe(false);
      expect(sim.warningViolation, `warning violation at width ${width}`).toBe(false);
      expect(sim.offscreenViolation, `offscreen violation at width ${width}`).toBe(false);
      expect(sim.mask, `full pool at width ${width}`).toBe(POOL_BITS);
      expect(sim.minWallGap).toBeGreaterThanOrEqual(230);
      expect(sim.minDoubleGap).toBeGreaterThanOrEqual(220);
    }
  });

  it('handles zero, negative, NaN and huge seeds without crashing', () => {
    const badSeeds: number[] = [0, -1, NaN, Infinity, -Infinity, 2 ** 40, 1.5];
    for (const seed of badSeeds) {
      const schedule = buildInfiniteSchedule(seed, 1200);
      expect(schedule.phases.length).toBeGreaterThan(0);
      expect(Number.isInteger(schedule.seed)).toBe(true);
      expect(schedule.seed).toBeGreaterThanOrEqual(0);
      expect(schedule.seed).toBeLessThanOrEqual(0xffffffff);
      expect(schedule.phases[0].start).toBe(0);
      expect(schedule.phases[0].kind).toBe('warmup');
      for (const phase of schedule.phases) {
        expect(phase.order.length).toBeGreaterThan(0);
        expect(phase.name.length).toBeGreaterThan(0);
      }
      // The schedule can be evaluated at early and late times without throwing.
      expect(infinitePhaseIndexAt(schedule, 0)).toBe(0);
      expect(infinitePhaseIndexAt(schedule, 240)).toBeGreaterThan(0);
      expect(infinitePhaseIndexAt(schedule, 900)).toBeGreaterThan(0);
    }

    const zero = buildInfiniteSchedule(0, 1200);
    const zeroAgain = buildInfiniteSchedule(0, 1200);
    expect(zero.phases.map((p) => p.order.join(','))).toEqual(zeroAgain.phases.map((p) => p.order.join(',')));
    // An engine with seed 0 also starts, runs and reaches the late mix.
    const engine = new GameEngine({ infiniteSeed: 0 });
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    engine.debugGod();
    engine.time = 239.9;
    for (let i = 0; i < 120; i++) engine.update(1 / 30, { axis: 0, dragTargetX: null, snap: false });
    expect(engine.time).toBeGreaterThan(DIFFICULTY.deepStart);
    expect(engine.infinitePoolMask).toBeGreaterThan(0);
  });

  it('supports the 0 s start, rotates the late mix and never repeats the same run', () => {
    const schedule = buildInfiniteSchedule(777, 2400);
    expect(schedule.phases[0].start).toBe(0);
    expect(schedule.phases[0].end).toBe(DIFFICULTY.deepStart);
    expect(schedule.phases[0].kind).toBe('warmup');
    expect(infinitePhaseIndexAt(schedule, 0)).toBe(0);
    // 0 s values keep the existing gentle curve.
    expect(speedFor(0)).toBe(320);
    expect(intervalFor(0)).toBe(1.1);

    const deepPhases = schedule.phases.filter((phase) => phase.start >= DIFFICULTY.deepStart);
    expect(deepPhases[0].start).toBe(DIFFICULTY.deepStart);
    expect(deepPhases.some((phase) => phase.name === 'FULL MIX')).toBe(true);
    expect(deepPhases.some((phase) => phase.name === 'PRESSURE')).toBe(true);
    expect(deepPhases.some((phase) => phase.name === 'TIGHTEN')).toBe(true);
    expect(deepPhases.some((phase) => phase.name === 'CROSS CURRENT')).toBe(true);
    expect(deepPhases.some((phase) => phase.name === 'OVERCLOCK')).toBe(true);
    expect(deepPhases.some((phase) => phase.name === 'TWIN STREAMS')).toBe(true);
    expect(deepPhases.some((phase) => phase.kind === 'surge')).toBe(true);
    // Pressure mixes never include single blocks.
    for (const phase of deepPhases) {
      if (phase.kind !== 'pressure') continue;
      expect(phase.order).not.toContain('SG');
    }
    // Late run keeps producing 30 s deep phases well past 20 minutes.
    expect(infinitePhaseIndexAt(schedule, 1500)).toBeGreaterThan(20);

    // Different seeds give different late mixes (the mode never repeats the same run).
    expect(scheduleSignature(1)).not.toBe(scheduleSignature(2));
    expect(scheduleSignature(0)).not.toBe(scheduleSignature(123456));
    expect(scheduleSignature(777)).toBe(scheduleSignature(777));
  });
});
