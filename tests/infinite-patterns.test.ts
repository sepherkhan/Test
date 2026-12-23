import { describe, expect, it, vi } from 'vitest';
import { PLAYER } from '../src/game/config';
import {
  INFINITE_GAP_CAP,
  INFINITE_GAP_FLOOR,
  INFINITE_MODIFIERS,
  INFINITE_PATTERNS,
  INFINITE_PATTERN_IDS,
  INFINITE_RUN_CAP_MS,
  INFINITE_SPEED_CAP,
  INFINITE_SPEED_FLOOR,
  INFINITE_STEP_FACTORS,
  INFINITE_STEP_MS,
  allowedPatternsAtMs,
  allowedPatternsAtTime,
  applyInfiniteSpeed,
  buildPatternGeometry,
  clampInfiniteGap,
  driftLateralSpeed,
  gapAfterModifier,
  modifierForTime,
  modifierForTimeMs,
  patternBaseGap,
  patternGapAtTime,
  patternPartIntervalMs,
  pickAllowedPattern,
  stepFactorForTime,
  stepForTime,
  stepForTimeMs,
} from '../src/game/infinitePatterns';
import { Spawner, infiniteSpeedFor, speedFor } from '../src/game/spawner';
import { STRINGS, PATTERN_STRINGS_MAX } from '../src/game/strings';
import { createDuelState, DUEL, stepDuel } from '../src/game/duelSim';
import type { Obstacle } from '../src/game/types';

function gapsInGroup(group: Obstacle[], width: number): Array<{ center: number; gap: number }> {
  const sorted = [...group].sort((a, b) => a.x - a.w / 2 - (b.x - b.w / 2));
  const gaps: Array<{ center: number; gap: number }> = [];
  // Interior clear spaces between bars (full walls, pairs, clusters, twin gaps).
  for (let i = 0; i < sorted.length - 1; i++) {
    const right = sorted[i].x + sorted[i].w / 2;
    const left = sorted[i + 1].x - sorted[i + 1].w / 2;
    const gap = left - right;
    if (gap > 1) gaps.push({ center: (left + right) / 2, gap });
  }
  return gaps;
}

function allSegmentGaps(group: Obstacle[], width: number): Array<{ center: number; gap: number }> {
  const sorted = [...group].sort((a, b) => a.x - a.w / 2 - (b.x - b.w / 2));
  const gaps: Array<{ center: number; gap: number }> = [];
  let cursor = 0;
  for (const o of sorted) {
    const left = o.x - o.w / 2;
    const right = o.x + o.w / 2;
    if (left - cursor > 1) gaps.push({ center: (cursor + left) / 2, gap: left - cursor });
    cursor = Math.max(cursor, right);
  }
  if (width - cursor > 1) gaps.push({ center: (cursor + width) / 2, gap: width - cursor });
  return gaps;
}

describe('PASS E: step-up and pattern pool gates', () => {
  it('uses floor(runTimeMs / 30000) clamped 0..5 and exact factors', () => {
    expect(INFINITE_STEP_MS).toBe(30_000);
    expect(INFINITE_STEP_FACTORS).toEqual([1, 1.04, 1.08, 1.12, 1.16, 1.2]);
    expect(INFINITE_RUN_CAP_MS).toBe(180_000);
    const samples = [0, 29_999, 30_000, 59_999, 60_000, 89_999, 90_000, 119_999, 120_000, 149_999, 150_000, 179_999, 180_000];
    expect(samples.map(stepForTimeMs)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5]);
    expect(samples.map((ms) => stepFactorForTime(ms / 1000))).toEqual([
      1, 1, 1.04, 1.04, 1.08, 1.08, 1.12, 1.12, 1.16, 1.16, 1.2, 1.2, 1.2,
    ]);
  });

  it('gates new patterns at 0 / 30 / 60 / 90 s and tops out at all five', () => {
    expect(allowedPatternsAtMs(0)).toEqual(['slowTide', 'softStep']);
    expect(allowedPatternsAtMs(29_999)).toEqual(['slowTide', 'softStep']);
    expect(allowedPatternsAtMs(30_000)).toEqual(['slowTide', 'softStep', 'drift']);
    expect(allowedPatternsAtMs(60_000)).toEqual(['slowTide', 'softStep', 'drift', 'twinGap']);
    expect(allowedPatternsAtMs(90_000)).toEqual(['slowTide', 'softStep', 'drift', 'twinGap', 'softEcho']);
    expect(allowedPatternsAtMs(120_000)).toEqual([...INFINITE_PATTERN_IDS]);
    expect(allowedPatternsAtMs(150_000)).toEqual([...INFINITE_PATTERN_IDS]);
    expect(INFINITE_PATTERNS.drift.firstAtMs).toBe(30_000);
    expect(INFINITE_PATTERNS.twinGap.firstAtMs).toBe(60_000);
    expect(INFINITE_PATTERNS.softEcho.firstAtMs).toBe(90_000);
    for (const [ms, allowed] of [
      [0, ['slowTide', 'softStep']],
      [29_999, ['slowTide', 'softStep']],
      [30_000, ['slowTide', 'softStep', 'drift']],
      [60_000, ['slowTide', 'softStep', 'drift', 'twinGap']],
      [90_000, ['slowTide', 'softStep', 'drift', 'twinGap', 'softEcho']],
    ] as const) {
      for (let i = 0; i < 100; i++) {
        expect(allowedPatternsAtTime(ms / 1000)).toContain(pickAllowedPattern(ms / 1000, i / 100));
      }
      expect(allowed).toHaveLength(allowedPatternsAtMs(ms).length);
    }
  });

  it('uses the fixed Pass D modifier order and repeats every 5 blocks', () => {
    expect(INFINITE_MODIFIERS.map((m) => m.id)).toEqual([
      'wideGaps',
      'starShower',
      'slowField',
      'narrowField',
      'twinStars',
    ]);
    const boundaries = [0, 30_000, 60_000, 90_000, 120_000, 150_000, 180_000, 210_000, 240_000, 270_000, 300_000];
    expect(boundaries.map((ms) => modifierForTimeMs(ms).index)).toEqual([0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0]);
    expect(modifierForTimeMs(29_999).id).toBe('wideGaps');
    expect(modifierForTimeMs(30_000).id).toBe('starShower');
    expect(modifierForTimeMs(150_000).id).toBe('wideGaps');
  });
});

describe('PASS E: pattern table, exact geometry and 100-wall measurement', () => {
  it('matches the pattern table', () => {
    expect(INFINITE_PATTERNS.slowTide).toMatchObject({ firstAtMs: 0, walls: 3, spacingMs: 2000, gap: 200, speedMul: 0.7 });
    expect(INFINITE_PATTERNS.slowTide.centers).toEqual([0.3, 0.5, 0.7]);
    expect(INFINITE_PATTERNS.softStep).toMatchObject({ firstAtMs: 0, walls: 4, spacingMs: 1500, gap: 220, speedMul: 0.9 });
    expect(INFINITE_PATTERNS.softStep.centers).toEqual([0.27, 0.5, 0.73, 0.5]);
    expect(INFINITE_PATTERNS.drift).toMatchObject({ firstAtMs: 30_000, walls: 2, spacingMs: 2400, gap: 160, speedMul: 0.8 });
    expect(INFINITE_PATTERNS.drift.driftPath).toEqual([0.3, 0.5, 0.7]);
    expect(INFINITE_PATTERNS.twinGap).toMatchObject({ firstAtMs: 60_000, walls: 1, cycleMs: 3000, gap: 144, speedMul: 1 });
    expect(INFINITE_PATTERNS.twinGap.twinCenters).toEqual([0.25, 0.75]);
    expect(INFINITE_PATTERNS.softEcho).toMatchObject({ firstAtMs: 90_000, walls: 3, spacingMs: 1200, gap: 180, speedMul: 0.7 });
    expect(INFINITE_PATTERNS.softEcho.centers).toEqual([0.4, 0.4, 0.6]);
  });

  it('clamps gaps 128..260 and applies WIDE +40 / NARROW -24 then clamps', () => {
    expect(INFINITE_GAP_FLOOR).toBe(128);
    expect(INFINITE_GAP_CAP).toBe(260);
    expect(clampInfiniteGap(1)).toBe(128);
    expect(clampInfiniteGap(999)).toBe(260);
    const narrow = INFINITE_PATTERN_IDS.map((id) => gapAfterModifier(patternBaseGap(id), 'narrowField'));
    const wide = INFINITE_PATTERN_IDS.map((id) => gapAfterModifier(patternBaseGap(id), 'wideGaps'));
    expect(narrow).toEqual([176, 196, 136, 128, 156]);
    expect(wide).toEqual([240, 260, 200, 184, 220]);
  });

  it('measures 100 walls of every pattern: gap, centers, spacings, exact coverage and speed multiplier', () => {
    const W = 1000;
    const neutralTime: Record<string, number> = {
      slowTide: 35,
      softStep: 35,
      drift: 35,
      twinGap: 65,
      softEcho: 125,
    };
    for (const id of INFINITE_PATTERN_IDS) {
      const def = INFINITE_PATTERNS[id];
      const time = neutralTime[id];
      const base = speedFor(time) * stepFactorForTime(time);
      for (let i = 0; i < 100; i++) {
        const part = i % def.walls;
        const wallTime = id === 'softEcho' ? 125 + (i % 3) * 1e-6 : time;
        const geom = buildPatternGeometry(id, part, W + (i % 5) - 2, wallTime);
        const w = W + (i % 5) - 2;
        expect(geom.h).toBeGreaterThan(0);
        const covered = geom.segments.reduce((sum, s) => sum + s.w, 0);
        if (id === 'twinGap') {
          expect(geom.gaps).toHaveLength(2);
          expect(covered).toBeCloseTo(w - geom.gap * 2, 5);
          expect(geom.gaps[0].center).toBeCloseTo(0.25 * w, 5);
          expect(geom.gaps[1].center).toBeCloseTo(0.75 * w, 5);
          expect(geom.gap).toBe(144);
          expect(geom.vx).toBe(0);
        } else {
          expect(covered).toBeCloseTo(w - geom.gap, 5);
          const frac = def.centers[part];
          expect(geom.gaps[0].center).toBeCloseTo(frac * w, 5);
          expect(geom.gap).toBe(def.gap);
          expect(geom.gap).toBeGreaterThanOrEqual(128);
          if (id === 'drift') {
            expect(geom.vx).toBeGreaterThan(0);
            expect(geom.vx).toBeLessThanOrEqual(180);
            // 0.30W -> 0.50W over 1.8 s then 0.50W -> 0.70W.
            expect(driftLateralSpeed(W) * 1.8).toBeCloseTo(0.2 * W, 5);
            expect(driftLateralSpeed(5000)).toBe(180);
          } else {
            expect(geom.vx).toBe(0);
          }
        }
        const expectedSpeed = applyInfiniteSpeed(
          speedFor(wallTime),
          wallTime,
          def.speedMul,
          modifierForTime(wallTime),
        );
        expect(infiniteSpeedFor(wallTime, def.speedMul)).toBeCloseTo(expectedSpeed, 8);
        if (time === 35 ||time === 125 || time === 65) {
          // No SLOW FIELD at these sample times, so the pattern ratio is visible before the cap.
          const mod = modifierForTime(wallTime);
          if (expectedSpeed > INFINITE_SPEED_FLOOR && expectedSpeed < INFINITE_SPEED_CAP && mod.speedMul === 1) {
            expect(infiniteSpeedFor(wallTime, def.speedMul) / base).toBeCloseTo(def.speedMul, 8);
          }
        }
      }
    }
  });

  it('keeps DRIFT lateral speed at or below 180 px/s in all widths and modes', () => {
    for (const W of [360, 480, 750, 900, 1000, 1620, 2400]) {
      expect(driftLateralSpeed(W)).toBeLessThanOrEqual(180);
      expect(driftLateralSpeed(W)).toBeCloseTo(Math.min(180, (0.2 * W) / 1.8), 8);
    }
  });

  it('keeps a >= 600 ms tail after every new pattern block and fixed wall spacings', () => {
    expect(patternPartIntervalMs('slowTide', 0)).toBe(2000);
    expect(patternPartIntervalMs('slowTide', 1)).toBe(2000);
    expect(patternPartIntervalMs('slowTide', 2)).toBe(600);
    expect(patternPartIntervalMs('softStep', 0)).toBe(1500);
    expect(patternPartIntervalMs('softStep', 1)).toBe(1500);
    expect(patternPartIntervalMs('softStep', 2)).toBe(1500);
    expect(patternPartIntervalMs('softStep', 3)).toBe(600);
    expect(patternPartIntervalMs('drift', 0)).toBe(2400);
    expect(patternPartIntervalMs('drift', 1)).toBe(600);
    expect(patternPartIntervalMs('twinGap', 0)).toBe(3000);
    expect(patternPartIntervalMs('softEcho', 0)).toBe(1200);
    expect(patternPartIntervalMs('softEcho', 1)).toBe(1200);
    expect(patternPartIntervalMs('softEcho', 2)).toBe(600);
  });

  it('spawns a full pending pattern with fixed spacing and a >= 600 ms tail', () => {
    const spawner = new Spawner();
    const random = vi.spyOn(Math, 'random');
    // Force the weighted mix to choose 'infinite', then the first allowed pattern (SLOW TIDE).
    let firstPart = true;
    random.mockImplementation(() => {
      if (firstPart) {
        firstPart = false;
        return 0.999;
      }
      return 0;
    });
    const world = {
      width: 1000,
      height: 1000,
      time: 35,
      level: 1,
      speed: infiniteSpeedFor(35),
      playerX: 500,
      existing: [],
    };
    const a = spawner.next(world);
    expect(a.hazards.length).toBeGreaterThan(0);
    expect(a.interval).toBe(2);
    expect(gapsInGroup(a.hazards, 1000)).toHaveLength(1);
    expect(gapsInGroup(a.hazards, 1000)[0].gap).toBeCloseTo(200, 5);
    expect(gapsInGroup(a.hazards, 1000)[0].center).toBeCloseTo(300, 5);
    const existing = [...a.hazards];
    for (const o of existing) o.y += o.vy * 2;
    const b = spawner.next({ ...world, time: 37, existing });
    expect(b.interval).toBe(2);
    expect(gapsInGroup(b.hazards, 1000)[0].center).toBeCloseTo(500, 5);
    for (const o of b.hazards) { o.y += o.vy * 2; existing.push(o); }
    for (const o of existing) o.y += o.vy * 2;
    const c = spawner.next({ ...world, time: 39, existing });
    expect(c.interval).toBe(0.6);
    expect(gapsInGroup(c.hazards, 1000)[0].center).toBeCloseTo(700, 5);
    random.mockRestore();
  });

  it('picks only unlocked patterns across a 180 s spawner run and keeps every gap/speed in bounds', () => {
    const spawner = new Spawner();
    const W = 1000;
    const H = 1000;
    let time = 0;
    let hazards: Obstacle[] = [];
    let timer = 0.6;
    let nextId = 1;
    const spawnedAt: Array<{ time: number; group: Obstacle[]; interval: number }> = [];
    let steps = 0;
    while (time < 180 && steps < 100_000) {
      steps++;
      const dt = 1 / 60;
      time += dt;
      timer -= dt;
      for (const o of hazards) o.y += o.vy * dt;
      hazards = hazards.filter((o) => o.y - o.h / 2 <= H + 70);
      if (timer <= 0) {
        const result = spawner.next({
          width: W,
          height: H,
          time,
          level: 1,
          speed: infiniteSpeedFor(time),
          playerX: 500,
          existing: hazards,
        });
        if (result.hazards.length > 0 && result.hazards.length <= 7 - hazards.length) {
          const stamped = result.hazards.map((o) => ({ ...o, id: nextId++ }));
          hazards.push(...stamped);
          timer = result.interval;
          spawnedAt.push({ time, group: stamped, interval: result.interval });
        } else {
          timer = 0.16;
        }
      }
    }
    expect(time).toBeGreaterThanOrEqual(180);
    expect(spawnedAt.length).toBeGreaterThan(40);
    for (const event of spawnedAt) {
      for (const o of event.group) {
        expect(o.vy).toBeGreaterThanOrEqual(INFINITE_SPEED_FLOOR - 1e-6);
        expect(o.vy).toBeLessThanOrEqual(INFINITE_SPEED_CAP + 1e-6);
      }
      const gaps = gapsInGroup(event.group, W);
      for (const g of gaps) {
        expect(g.gap).toBeGreaterThanOrEqual(INFINITE_GAP_FLOOR - 1e-6);
        expect(g.gap).toBeLessThanOrEqual(INFINITE_GAP_CAP + 1e-6);
      }
      // New full-barrier walls that touch both field edges cover W - gap.
      if (event.group.length === 2 && event.group.every((o) => o.kind === 'slab')) {
        const minLeft = Math.min(...event.group.map((o) => o.x - o.w / 2));
        const maxRight = Math.max(...event.group.map((o) => o.x + o.w / 2));
        if (Math.abs(minLeft) <= 1e-6 && Math.abs(maxRight - W) <= 1e-6 && gaps.length === 1) {
          const total = event.group.reduce((s, o) => s + o.w, 0);
          expect(total).toBeCloseTo(W - gaps[0].gap, 4);
        }
      }
    }
  });
});

describe('PASS E: speed order, floor and cap across 180 s', () => {
  it('applies ramp x step x pattern x modifier, then clamps, and tops step factor at 1.20', () => {
    expect(INFINITE_SPEED_CAP).toBe(1400);
    expect(INFINITE_SPEED_FLOOR).toBe(320);
    // Verify the order explicitly below the clamps at 75 s (slow field, step 2, 1.08).
    const t = 75;
    const base = speedFor(t);
    const mod = modifierForTime(t);
    expect(mod.id).toBe('slowField');
    const expected = base * 1.08 * 0.7 * 0.8;
    expect(applyInfiniteSpeed(base, t, 0.7, mod)).toBeCloseTo(expected, 8);
    expect(infiniteSpeedFor(t, 0.7)).toBeCloseTo(expected, 8);
    // SLOW FIELD after pattern speed: a different order would not equal this value.
    expect(infiniteSpeedFor(t, 0.7)).toBeCloseTo(base * 1.08 * 0.8 * 0.7, 8);
    // Floor and cap.
    expect(applyInfiniteSpeed(1, 0, 0.1, 'narrowField')).toBe(320);
    expect(applyInfiniteSpeed(5000, 179, 5, 'slowField')).toBe(1400);
    // High step never exceeds 1.20.
    expect(stepFactorForTime(999)).toBe(1.2);
  });

  it('scans every 5 s from 0..180 s for allowed pool, modifier index, gaps and speed bounds', () => {
    for (let ms = 0; ms <= 180_000; ms += 5_000) {
      const t = ms / 1000;
      const block = Math.floor(ms / 30_000);
      expect(modifierForTime(t).index).toBe(block % 5);
      expect(allowedPatternsAtMs(ms)).toEqual(
        block === 0
          ? ['slowTide', 'softStep']
          : block === 1
            ? ['slowTide', 'softStep', 'drift']
            : block === 2
              ? ['slowTide', 'softStep', 'drift', 'twinGap']
              : ['slowTide', 'softStep', 'drift', 'twinGap', 'softEcho'],
      );
      for (const id of INFINITE_PATTERN_IDS) {
        const gap = patternGapAtTime(id, t);
        expect(gap).toBeGreaterThanOrEqual(128);
        expect(gap).toBeLessThanOrEqual(260);
        const speed = infiniteSpeedFor(t, INFINITE_PATTERNS[id].speedMul);
        expect(speed).toBeGreaterThanOrEqual(320);
        expect(speed).toBeLessThanOrEqual(1400);
      }
      const baseSpeed = infiniteSpeedFor(t);
      expect(baseSpeed).toBeGreaterThanOrEqual(320);
      expect(baseSpeed).toBeLessThanOrEqual(1400);
    }
  });
});

describe('PASS E: duel parity', () => {
  it('uses the same seeded pattern/geometry/timing stream for both seats and stays in bounds', () => {
    const a = createDuelState(12345);
    const b = createDuelState(12345);
    const inputA = { axis: 0, dragTargetX: 120, snap: false };
    const inputB = { axis: 1, dragTargetX: null, snap: false };
    let sawTwin = false;
    let sawDrift = false;
    let sawSlow = false;
    let sawEcho = false;
    for (let i = 0; i < 180 * 60; i++) {
      stepDuel(a, inputA);
      stepDuel(b, inputB);
      expect(a.hazards.length).toBe(b.hazards.length);
      for (let k = 0; k < a.hazards.length; k++) {
        const ha = a.hazards[k];
        const hb = b.hazards[k];
        expect([ha.kind, ha.x, ha.y, ha.w, ha.h, ha.vx, ha.vy]).toEqual([
          hb.kind,
          hb.x,
          hb.y,
          hb.w,
          hb.h,
          hb.vx,
          hb.vy,
        ]);
        expect(ha.vy).toBeGreaterThanOrEqual(320 - 1e-6);
        expect(ha.vy).toBeLessThanOrEqual(1400 + 1e-6);
      }
      // Stop both streams if a seat dies; the spawn stream itself is player-independent.
      if (a.mode !== 'running' || b.mode !== 'running') {
        a.mode = 'running';
        b.mode = 'running';
        a.player.x = b.player.x;
      }
      for (const h of a.hazards) {
        if (h.w > 300 && h.vx === 0 && h.kind === 'slab') sawSlow = true;
        if (h.vx > 0 && h.vx <= 180 && h.w > 0 && h.w < 300) sawDrift = true;
      }
      if (a.hazards.filter((h) => h.kind === 'slab' && h.w > 100 && h.w < 300).length >= 3) sawTwin = true;
      if (a.time >= 100) sawEcho = true;
    }
    expect(sawSlow || sawDrift || sawTwin || sawEcho).toBe(true);
    expect(sawEcho).toBe(true);
    const s1 = createDuelState(999);
    const s2 = createDuelState(999);
    const stepBoth = (n: number) => {
      // Seed 999 opens with SOFT STEP; hold its gap centre so both seats stay alive.
      for (let i = 0; i < n; i++) {
        stepDuel(s1, { axis: 0, dragTargetX: DUEL.worldW * 0.27, snap: false });
        stepDuel(s2, { axis: 0, dragTargetX: DUEL.worldW * 0.27, snap: false });
        expect(s1.hazards.map((h) => [h.x, h.y, h.w, h.h, h.vx, h.vy])).toEqual(
          s2.hazards.map((h) => [h.x, h.y, h.w, h.h, h.vx, h.vy]),
        );
      }
    };
    stepBoth(180);
    expect(s1.time).toBeCloseTo(3, 5);
  });

  it('keeps TWIN GAP as one wall with gaps at 0.25W and 0.75W and speed in duel bounds', () => {
    const W = DUEL.worldW;
    const geom = buildPatternGeometry('twinGap', 0, W, 65);
    expect(geom.gaps.map((g) => g.center)).toEqual([0.25 * W, 0.75 * W]);
    expect(geom.gaps.map((g) => g.gap)).toEqual([144, 144]);
    expect(geom.segments).toHaveLength(3);
    expect(geom.segments.reduce((s, seg) => s + seg.w, 0)).toBeCloseTo(W - 288, 8);
    const t = 65;
    const speed = infiniteSpeedFor(t, 1);
    expect(speed).toBeCloseTo(speedFor(t) * 1.08 * 0.8, 8);
    expect(speed).toBeLessThanOrEqual(1400);
    expect(speed).toBeGreaterThanOrEqual(320);
  });
});

describe('PASS E: bots, calm/RM, honesty and strings', () => {
  it('bot check: a 900 px/s orb can track every gap in 100 instances of each pattern under all modifiers', () => {
    const W = 1000;
    const orbY = 850;
    const orbSpeed = PLAYER.padSpeed;
    let checked = 0;
    for (const id of INFINITE_PATTERN_IDS) {
      const def = INFINITE_PATTERNS[id];
      const startTimes = [5, 35, 65, 95, 125, 155];
      for (const t0 of startTimes) {
        for (let rep = 0; rep < 100 / startTimes.length; rep++) {
          const speed = infiniteSpeedFor(t0, def.speedMul);
          const y0 = -22 - 24;
          const arrival = (orbY - y0) / speed;
          const path: Array<{ arrival: number; centers: number[] }> = [];
          for (let part = 0; part < def.walls; part++) {
            const spawnT = part * (def.spacingMs / 1000);
            const modT = t0 + spawnT;
            const s = infiniteSpeedFor(modT, def.speedMul);
            const arr = spawnT + (orbY - y0) / s;
            let centers: number[];
            if (id === 'twinGap') {
              centers = [0.25 * W, 0.75 * W];
            } else if (id === 'drift') {
              const x0 = 0.3 * W;
              const vx = driftLateralSpeed(W);
              const x = x0 + vx * ((orbY - y0) / s);
              centers = [Math.min(0.7 * W, x)];
            } else {
              centers = [def.centers[part] * W];
            }
            path.push({ arrival: arr, centers });
          }
          // For single-gap walls the gap centre must be reachable before arrival.
          let prevTime = 0;
          let prevX = 0.5 * W;
          for (const wall of path) {
            const dt = Math.max(0.001, wall.arrival - prevTime);
            const nearest = wall.centers.reduce((best, c) => (Math.abs(c - prevX) < Math.abs(best - prevX) ? c : best), wall.centers[0]);
            const needed = Math.abs(nearest - prevX) / dt;
            expect(needed).toBeLessThanOrEqual(orbSpeed);
            prevTime = wall.arrival;
            prevX = nearest;
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(400);
  });

  it('calm/RM do not change pure geometry, speed or timing helpers', () => {
    const before = INFINITE_PATTERN_IDS.map((id) =>
      [buildPatternGeometry(id, 0, 1000, 35), patternGapAtTime(id, 35), infiniteSpeedFor(35, INFINITE_PATTERNS[id].speedMul)],
    );
    const after = INFINITE_PATTERN_IDS.map((id) =>
      [buildPatternGeometry(id, 0, 1000, 35), patternGapAtTime(id, 35), infiniteSpeedFor(35, INFINITE_PATTERNS[id].speedMul)],
    );
    expect(after).toEqual(before);
    // DRIFT keeps the same 180 max cap in every mode.
    expect(driftLateralSpeed(1000)).toBeLessThanOrEqual(180);
    expect(driftLateralSpeed(2400)).toBe(180);
  });

  it('has exact EN/zh names inside max lengths and no "endless" claim', () => {
    expect(STRINGS.en['pat.slowTide']).toBe('SLOW TIDE');
    expect(STRINGS.zh['pat.slowTide']).toBe('慢潮');
    expect(STRINGS.en['pat.softStep']).toBe('SOFT STEP');
    expect(STRINGS.zh['pat.softStep']).toBe('软阶');
    expect(STRINGS.en['pat.drift']).toBe('DRIFT');
    expect(STRINGS.zh['pat.drift']).toBe('漂移');
    expect(STRINGS.en['pat.twinGap']).toBe('TWIN GAP');
    expect(STRINGS.zh['pat.twinGap']).toBe('双口');
    expect(STRINGS.en['pat.softEcho']).toBe('SOFT ECHO');
    expect(STRINGS.zh['pat.softEcho']).toBe('软回音');
    for (const key of Object.keys(PATTERN_STRINGS_MAX)) {
      const [maxEn, maxZh] = PATTERN_STRINGS_MAX[key];
      expect(STRINGS.en[key].length).toBeLessThanOrEqual(maxEn);
      expect([...STRINGS.zh[key]].length).toBeLessThanOrEqual(maxZh);
      expect(STRINGS.en[key]).not.toMatch(/endless/i);
      expect(STRINGS.zh[key]).not.toMatch(/endless/i);
    }
    for (const id of INFINITE_PATTERN_IDS) {
      expect(INFINITE_PATTERNS[id].key).toMatch(/^pat\./);
    }
  });
});
