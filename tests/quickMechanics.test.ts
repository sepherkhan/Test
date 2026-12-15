import { describe, expect, it } from 'vitest';
import { DIFFICULTY } from '../src/game/config';
import { MECH } from '../src/game/mechanics';
import {
  QUICK_MECH,
  QUICK_MECH_CODES,
  QUICK_MECH_INTRO,
  createQuickMechState,
  quickMechBlocksWalls,
  quickMechFanAngle,
  quickMechGapCentre,
  quickMechGapWidth,
  quickMechLaserX,
  quickMechMirrorFlip,
  quickMechMirrorFlipped,
  quickMechPhaseOf,
  quickMechShrinkProgress,
  quickMechSpeedFactorAt,
  quickMechSplitProgress,
  quickMechTimeline,
  stepQuickMechanics,
  type QuickMechEvent,
  type QuickMechState,
} from '../src/game/quickMechanics';

const WALL_CODES = new Set(['WG', 'PR', 'CO', 'CC', 'ST', 'DG', 'DR', 'MG', 'MF', 'CG']);

function eventOf(timeline: readonly QuickMechEvent[], code: QuickMechEvent['code']): QuickMechEvent {
  const event = timeline.find((e) => e.code === code);
  if (!event) throw new Error(`no event with code ${code}`);
  return event;
}

function stepTo(state: QuickMechState, time: number): void {
  stepQuickMechanics(state, time, 0.001);
}

describe('quick mechanic timeline', () => {
  it('same seed gives the same timeline twice', () => {
    const a = quickMechTimeline(1234);
    const b = quickMechTimeline(1234);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(30);
    expect(quickMechTimeline(4321)).not.toEqual(a);
    expect(quickMechTimeline(NaN)).toEqual(quickMechTimeline(0));
    expect(quickMechTimeline(-1)).toEqual(quickMechTimeline(0xffff));

    for (let i = 0; i < a.length; i++) {
      expect(a[i].index).toBe(i);
      if (i > 0) expect(a[i].warnAt).toBeGreaterThanOrEqual(a[i - 1].end);
    }
    expect(a[0].warnAt).toBe(QUICK_MECH.firstWarnAt);
    expect(a[0].tier).toBe('intro');
    expect(a[a.length - 1].end).toBeLessThanOrEqual(QUICK_MECH.matchSeconds);
    expect(a[a.length - 1].end).toBeGreaterThan(280);
  });

  it('the full mechanic pool appears across a long 300 s round', () => {
    for (const seed of [1, 42, 1234, 65535]) {
      const timeline = quickMechTimeline(seed);
      const codes = new Set(timeline.map((e) => e.code));
      expect(codes.size).toBe(QUICK_MECH_CODES.length);
      for (const code of QUICK_MECH_CODES) expect(codes.has(code)).toBe(true);

      const intro = timeline.filter((e) => e.tier === 'intro');
      expect(intro.map((e) => e.code)).toEqual([...QUICK_MECH_INTRO]);
      expect(new Set(intro.map((e) => e.code)).size).toBe(QUICK_MECH_INTRO.length);

      const mix = timeline.filter((e) => e.tier === 'mix');
      expect(new Set(mix.map((e) => e.code)).size).toBe(QUICK_MECH_CODES.length);
      expect(mix.length).toBeGreaterThanOrEqual(QUICK_MECH_CODES.length);

      const deep = timeline.filter((e) => e.tier === 'deep');
      expect(deep.length).toBeGreaterThan(5);
      for (const event of deep) expect(event.at).toBeGreaterThanOrEqual(QUICK_MECH.deepStart);

      // Every code appears again after its intro, so the rotation never goes stale.
      for (const code of QUICK_MECH_CODES) {
        expect(timeline.filter((e) => e.code === code).length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('each mechanic gets its warning before it acts and phases step correctly', () => {
    const timeline = quickMechTimeline(2026);
    for (const event of timeline) {
      expect(event.warningLead).toBeGreaterThanOrEqual(QUICK_MECH.minWarning);
      expect(event.warnAt).toBeLessThan(event.at);
      expect(event.warningLead).toBeCloseTo(event.at - event.warnAt, 9);
      expect(event.end).toBeGreaterThan(event.at);
      expect(event.duration).toBeCloseTo(event.end - event.at, 9);
      expect(event.banner.length).toBeGreaterThan(0);
      expect(event.blocksWalls).toBe(event.code === 'LS' || event.code === 'FN' || event.code === 'SZ');

      expect(quickMechPhaseOf(event, event.warnAt - 0.001)).toBe('idle');
      expect(quickMechPhaseOf(event, event.warnAt)).toBe('warning');
      expect(quickMechPhaseOf(event, event.at - 0.001)).toBe('warning');
      expect(quickMechPhaseOf(event, event.at)).toBe('active');
      expect(quickMechPhaseOf(event, event.end - 0.001)).toBe('active');
      expect(quickMechPhaseOf(event, event.end)).toBe('idle');
    }

    const state = createQuickMechState(2026);
    const modifiers = state.modifiers;
    stepTo(state, 0);
    expect(state.phase).toBe('idle');
    expect(state.event).toBeNull();
    expect(state.timeline).toEqual(timeline);
    expect(state.nextEvent).toBe(state.timeline[0]);
    expect(state.modifiers.code).toBeNull();

    for (const event of timeline) {
      stepTo(state, event.warnAt + 0.001);
      expect(state.phase).toBe('warning');
      expect(state.warning).toBe(true);
      expect(state.active).toBe(false);
      expect(state.index).toBe(event.index);
      expect(state.event).toEqual(event);
      expect(state.event).toBe(state.timeline[event.index]);
      expect(state.warned).toBe(true);
      expect(state.started).toBe(false);
      expect(state.warnRemaining).toBeGreaterThan(0);
      expect(state.modifiers.warning).toBe(true);

      stepTo(state, event.at + 0.001);
      expect(state.phase).toBe('active');
      expect(state.warning).toBe(false);
      expect(state.active).toBe(true);
      expect(state.index).toBe(event.index);
      expect(state.started).toBe(true);
      expect(state.warned).toBe(false);
      expect(state.activeRemaining).toBeGreaterThan(0);

      stepTo(state, event.end + 0.001);
      expect(state.phase).toBe('idle');
      expect(state.event).toBeNull();
      expect(state.ended).toBe(true);
      expect(state.modifiers.code).toBeNull();
      // The modifier block is reused, never reallocated.
      expect(state.modifiers).toBe(modifiers);
    }
  });
});

describe('quick mechanic fairness limits', () => {
  it('hazard costs, non-overlap, warnings and the full pool stay within the rules', () => {
    for (const seed of [7, 99, 2026, 65535]) {
      const timeline = quickMechTimeline(seed);
      let maxCost = 0;
      for (let i = 0; i < timeline.length; i++) {
        const event = timeline[i];
        expect(event.cost).toBeGreaterThanOrEqual(1);
        expect(event.cost).toBeLessThanOrEqual(DIFFICULTY.maxHazards);
        maxCost = Math.max(maxCost, event.cost);
        expect(event.warningLead).toBeGreaterThanOrEqual(QUICK_MECH.minWarning);
        // Events do not overlap (warning or active), so only one mechanic is live at once.
        if (i > 0) expect(event.warnAt).toBeGreaterThanOrEqual(timeline[i - 1].end);
      }
      expect(maxCost).toBeLessThanOrEqual(7);
      // The intro teaches one new mechanic at a time.
      expect(timeline.filter((e) => e.tier === 'intro').map((e) => e.code)).toEqual([...QUICK_MECH_INTRO]);
    }
  });

  it('wall-style mechanics keep fair gaps at every time', () => {
    const timeline = quickMechTimeline(2026);
    for (const event of timeline) {
      if (!WALL_CODES.has(event.code)) continue;
      const samples = [0, event.duration * 0.25, event.duration * 0.5, event.duration * 0.75, event.duration * 0.99];
      for (const elapsed of samples) {
        const w0 = quickMechGapWidth(event, elapsed, 0);
        expect(w0).toBeGreaterThanOrEqual(QUICK_MECH.minGap);
        if (event.gap2 > 0) {
          const w1 = quickMechGapWidth(event, elapsed, 1);
          if (event.code === 'CG') {
            // The second gap is the collapsing decoy; the fixed gap stays 280.
            expect(w1).toBeGreaterThanOrEqual(0);
            expect(w1).toBeLessThanOrEqual(event.gap2);
            expect(w0).toBe(280);
          } else {
            expect(w1).toBeGreaterThanOrEqual(QUICK_MECH.minDoubleGap);
          }
        }
        const c0 = quickMechGapCentre(event, elapsed, 0);
        expect(c0 - w0 / 2).toBeGreaterThanOrEqual(-0.001);
        expect(c0 + w0 / 2).toBeLessThanOrEqual(QUICK_MECH.fieldW + 0.001);
        if (event.gaps.length > 1) {
          const c1 = quickMechGapCentre(event, elapsed, 1);
          const w1 = quickMechGapWidth(event, elapsed, 1);
          expect(c1 - w1 / 2).toBeGreaterThanOrEqual(-0.001);
          expect(c1 + w1 / 2).toBeLessThanOrEqual(QUICK_MECH.fieldW + 0.001);
        }
      }
      if (event.code === 'SP') {
        expect(event.gap).toBe(QUICK_MECH.minGap);
        expect(event.splitOffset).toBe(150);
        // Final split children leave a 230 gap: 2 x (150 - 35).
        expect(2 * (event.splitOffset - MECH.splitter.childW / 2)).toBe(QUICK_MECH.minGap);
      }
    }
  });

  it('special mechanics have safe warnings, lanes and limits', () => {
    const timeline = quickMechTimeline(2026);
    for (const event of timeline) {
      if (event.code === 'LS') {
        expect(event.dir === -1 || event.dir === 1).toBe(true);
        expect(event.blocksWalls).toBe(true);
        expect(event.duration).toBe(MECH.laser.crossing);
        expect(event.warningLead).toBeGreaterThanOrEqual(MECH.laser.warn);
        const half = event.width / 2;
        for (const k of [0, 0.25, 0.5, 0.75, 1]) {
          const laserX = quickMechLaserX(event, event.duration * k);
          expect(laserX).toBeGreaterThanOrEqual(-half);
          expect(laserX).toBeLessThanOrEqual(QUICK_MECH.fieldW + half);
        }
        // The safe lane is on the far side of the sweep.
        if (event.dir > 0) expect(quickMechLaserX(event, event.duration)).toBeLessThanOrEqual(QUICK_MECH.fieldW - MECH.laser.safeLane);
        else expect(quickMechLaserX(event, event.duration)).toBeGreaterThanOrEqual(MECH.laser.safeLane);
      }
      if (event.code === 'FN') {
        expect(event.x).toBeGreaterThanOrEqual(MECH.fan.hubMin);
        expect(event.x).toBeLessThanOrEqual(MECH.fan.hubMax);
        expect(event.count).toBe(3);
        expect(event.duration).toBe(MECH.fan.active);
        expect(event.warningLead).toBeGreaterThanOrEqual(MECH.fan.warn);
        expect(event.blocksWalls).toBe(true);
        // Arms reach 320 from the hub; both field edges keep at least 150 units safe.
        expect(event.x - MECH.fan.armLen).toBeGreaterThanOrEqual(150);
        expect(QUICK_MECH.fieldW - (event.x + MECH.fan.armLen)).toBeGreaterThanOrEqual(150);
      }
      if (event.code === 'SZ') {
        expect(event.width).toBe(MECH.zone.width);
        expect(event.x - event.width / 2).toBeGreaterThanOrEqual(10);
        expect(event.x + event.width / 2).toBeLessThanOrEqual(QUICK_MECH.fieldW - 10);
        expect(event.duration).toBe(MECH.zone.active);
        expect(event.warningLead).toBeGreaterThanOrEqual(MECH.zone.warn);
        expect(event.blocksWalls).toBe(true);
      }
      if (event.code === 'MF') {
        expect(event.warningLead).toBeGreaterThanOrEqual(QUICK_MECH.minWarning);
        expect(event.duration).toBeGreaterThan(QUICK_MECH.minWarning);
        if (event.gaps.length > 1) expect(event.gap).toBeGreaterThanOrEqual(QUICK_MECH.minDoubleGap);
        else expect(event.gap).toBeGreaterThanOrEqual(QUICK_MECH.minGap);
      }
      if (event.code === 'SP') {
        expect(event.duration).toBeGreaterThan(MECH.splitter.splitTime);
        expect(event.splitY).toBe(MECH.splitter.splitY);
      }
      if (event.code === 'BN') {
        expect(event.x).toBeGreaterThanOrEqual(60);
        expect(event.x).toBeLessThanOrEqual(940);
      }
      if (event.code === 'HM') {
        expect(event.x).toBeGreaterThanOrEqual(60);
        expect(event.x).toBeLessThanOrEqual(940);
        expect(event.lockY).toBe(MECH.homing.lockY);
        expect(event.maxLateral).toBe(MECH.homing.steer);
      }
      if (event.code === 'FS' || event.code === 'DS') {
        expect(event.x - event.blockW / 2).toBeGreaterThanOrEqual(0);
        expect(event.x + event.blockW / 2).toBeLessThanOrEqual(QUICK_MECH.fieldW);
        expect(event.count).toBe(event.code === 'FS' ? 4 : 5);
      }
    }
  });

  it('the timeline has no out-of-range values', () => {
    for (const seed of [0, 1, 1234, 65535]) {
      const timeline = quickMechTimeline(seed);
      for (const event of timeline) {
        const numbers: Array<[string, number]> = [
          ['warnAt', event.warnAt],
          ['at', event.at],
          ['end', event.end],
          ['warningLead', event.warningLead],
          ['cost', event.cost],
          ['x', event.x],
          ['gap', event.gap],
          ['gap2', event.gap2],
          ['width', event.width],
          ['height', event.height],
          ['blockW', event.blockW],
          ['count', event.count],
          ['spacing', event.spacing],
          ['speed', event.speed],
          ['speedScale', event.speedScale],
          ['lateral', event.lateral],
          ['range', event.range],
          ['duration', event.duration],
          ['lockY', event.lockY],
          ['maxLateral', event.maxLateral],
          ['splitY', event.splitY],
          ['splitOffset', event.splitOffset],
        ];
        for (const [name, value] of numbers) {
          expect(Number.isFinite(value), `${event.code} ${name}`).toBe(true);
        }
        expect(event.warnAt).toBeGreaterThanOrEqual(0);
        expect(event.warnAt).toBeLessThan(event.at);
        expect(event.at).toBeLessThan(event.end);
        expect(event.end).toBeLessThanOrEqual(QUICK_MECH.matchSeconds);
        expect(event.speed).toBeGreaterThan(0);
        expect(event.speedScale).toBeGreaterThan(0);
        expect(event.duration).toBeGreaterThan(0);
        expect(event.x).toBeGreaterThanOrEqual(0);
        expect(event.x).toBeLessThanOrEqual(QUICK_MECH.fieldW);
        expect(event.lateral).toBeGreaterThanOrEqual(0);
        expect(event.gaps.length).toBeLessThanOrEqual(2);
        for (const gap of event.gaps) {
          expect(Number.isFinite(gap.centre)).toBe(true);
          expect(Number.isFinite(gap.width)).toBe(true);
          expect(gap.width).toBeGreaterThan(0);
          expect(gap.centre - gap.width / 2).toBeGreaterThanOrEqual(-0.001);
          expect(gap.centre + gap.width / 2).toBeLessThanOrEqual(QUICK_MECH.fieldW + 0.001);
        }
      }
    }
  });
});

describe('quick mechanic modifiers', () => {
  it('exposes moving gaps, shrinking gaps, collapsing gaps and mirror flips', () => {
    const timeline = quickMechTimeline(2026);
    const state = createQuickMechState(2026);

    const mg = eventOf(timeline, 'MG');
    stepTo(state, mg.warnAt + mg.warningLead / 2);
    expect(state.phase).toBe('warning');
    expect(state.modifiers.code).toBe('MG');
    expect(state.modifiers.warning).toBe(true);
    expect(state.modifiers.gapWidth).toBe(mg.gap);
    stepTo(state, mg.at + 0.4);
    expect(state.phase).toBe('active');
    expect(state.modifiers.code).toBe('MG');
    expect(state.modifiers.hazard).toBe('moving-gap-wall');
    expect(state.modifiers.gapWidth).toBeGreaterThanOrEqual(QUICK_MECH.minGap);
    expect(state.modifiers.gapCentre).toBeGreaterThanOrEqual(state.modifiers.gapMin);
    expect(state.modifiers.gapCentre).toBeLessThanOrEqual(state.modifiers.gapMax);
    const earlyCentre = state.modifiers.gapCentre;
    stepTo(state, mg.at + 1.2);
    expect(state.modifiers.gapCentre).not.toBe(earlyCentre);

    const dr = eventOf(timeline, 'DR');
    stepTo(state, dr.at + 0.5);
    expect(state.modifiers.code).toBe('DR');
    expect(state.modifiers.gapCentre).toBeGreaterThanOrEqual(250);
    expect(state.modifiers.gapCentre).toBeLessThanOrEqual(750);
    expect(quickMechGapCentre(dr, 0)).toBeCloseTo(dr.x, 9);

    const st = eventOf(timeline, 'ST');
    stepTo(state, st.warnAt + 0.05);
    expect(state.modifiers.gapWidth).toBe(300);
    stepTo(state, st.at + st.duration * 0.95);
    expect(state.modifiers.code).toBe('ST');
    expect(state.modifiers.gapWidth).toBeGreaterThanOrEqual(QUICK_MECH.minGap);
    expect(state.modifiers.gapWidth).toBeLessThan(300);
    expect(state.modifiers.shrink).toBeGreaterThan(0);
    expect(quickMechShrinkProgress(st, st.duration)).toBe(1);

    const cg = eventOf(timeline, 'CG');
    expect(quickMechGapWidth(cg, 0, 0)).toBe(280);
    expect(quickMechGapWidth(cg, 0, 1)).toBe(260);
    expect(quickMechGapWidth(cg, cg.duration, 0)).toBe(280);
    expect(quickMechGapWidth(cg, cg.duration, 1)).toBeLessThan(10);
    stepTo(state, cg.at + cg.duration * 0.95);
    expect(state.modifiers.gapWidth).toBe(280);
    expect(state.modifiers.gap2Width).toBeLessThan(20);
    expect(state.modifiers.shrink).toBeGreaterThan(0.5);

    const mf = eventOf(timeline, 'MF');
    const flipStart = (MECH.mirror.flipY + MECH.wallH / 2 + 24) / mf.speed;
    expect(quickMechMirrorFlip(mf, 0)).toBe(0);
    expect(quickMechMirrorFlipped(mf, 0)).toBe(false);
    expect(quickMechMirrorFlip(mf, flipStart + MECH.mirror.flipTime)).toBe(1);
    expect(quickMechMirrorFlipped(mf, flipStart + MECH.mirror.flipTime)).toBe(true);
    expect(quickMechGapCentre(mf, flipStart + MECH.mirror.flipTime, 0)).toBeCloseTo(QUICK_MECH.fieldW - mf.x, 6);
    const flippedAt = mf.at + flipStart + MECH.mirror.flipTime + 0.01;
    if (flippedAt < mf.end) {
      stepTo(state, flippedAt);
      expect(state.modifiers.code).toBe('MF');
      expect(state.modifiers.mirrorFlipped).toBe(true);
      expect(state.modifiers.mirrorFlip).toBe(1);
      expect(state.modifiers.gapCentre).toBeCloseTo(QUICK_MECH.fieldW - mf.x, 6);
    }

    const sp = eventOf(timeline, 'SP');
    expect(quickMechSplitProgress(sp, 0)).toBe(0);
    expect(quickMechSplitProgress(sp, sp.duration)).toBe(1);
    stepTo(state, sp.at + sp.duration * 0.9);
    expect(state.modifiers.code).toBe('SP');
    expect(state.modifiers.split).toBeGreaterThan(0);
    expect(state.modifiers.gapWidth).toBe(QUICK_MECH.minGap);
  });

  it('exposes laser sweep, safe lane, fan and speed zone modifiers', () => {
    const timeline = quickMechTimeline(2026);
    const state = createQuickMechState(2026);

    const ls = eventOf(timeline, 'LS');
    stepTo(state, ls.warnAt + 0.1);
    expect(state.phase).toBe('warning');
    expect(state.modifiers.laserDir).toBe(ls.dir);
    expect(state.modifiers.safeLaneWidth).toBe(MECH.laser.safeLane);
    expect(state.modifiers.safeLaneX).toBe(ls.dir > 0 ? QUICK_MECH.fieldW - MECH.laser.safeLane : 0);
    expect(quickMechBlocksWalls(state)).toBe(true);
    stepTo(state, ls.at + ls.duration / 2);
    expect(state.phase).toBe('active');
    expect(state.modifiers.code).toBe('LS');
    const laserMid = state.modifiers.laserX;
    expect(laserMid).toBeGreaterThanOrEqual(0);
    expect(laserMid).toBeLessThanOrEqual(QUICK_MECH.fieldW);
    expect(quickMechLaserX(ls, ls.duration / 2)).toBeCloseTo(laserMid, 6);
    stepTo(state, ls.at + ls.duration * 0.9);
    expect(state.modifiers.laserX).not.toBe(laserMid);

    const fn = eventOf(timeline, 'FN');
    stepTo(state, fn.warnAt + 0.1);
    expect(state.modifiers.code).toBe('FN');
    expect(state.modifiers.fanAngle).toBe(0);
    expect(state.modifiers.fanSafeRadius).toBe(MECH.fan.safe);
    expect(quickMechBlocksWalls(state)).toBe(true);
    stepTo(state, fn.at + fn.duration / 2);
    expect(state.phase).toBe('active');
    expect(state.modifiers.fanHubX).toBe(fn.x);
    expect(state.modifiers.fanAngle).toBeGreaterThan(0);
    expect(state.modifiers.fanAngle).toBeCloseTo(quickMechFanAngle(fn, fn.duration / 2), 6);

    const sz = eventOf(timeline, 'SZ');
    stepTo(state, sz.warnAt + 0.1);
    expect(state.modifiers.code).toBe('SZ');
    expect(state.modifiers.zoneActive).toBe(false);
    expect(quickMechSpeedFactorAt(state, sz.x)).toBe(1);
    expect(quickMechBlocksWalls(state)).toBe(true);
    stepTo(state, sz.at + sz.duration / 2);
    expect(state.phase).toBe('active');
    expect(state.modifiers.zoneActive).toBe(true);
    expect(state.modifiers.zoneWidth).toBe(MECH.zone.width);
    expect(state.modifiers.zoneFactor).toBe(MECH.zone.factor);
    expect(quickMechSpeedFactorAt(state, sz.x)).toBe(MECH.zone.factor);
    expect(quickMechSpeedFactorAt(state, sz.x - sz.width / 2 + 1)).toBe(MECH.zone.factor);
    expect(quickMechSpeedFactorAt(state, sz.x + sz.width / 2 + 1)).toBe(1);
    expect(quickMechSpeedFactorAt(state, NaN)).toBe(1);
  });
});

describe('quick mechanic bad inputs', () => {
  it('bad seeds, bad times, bad dt and malformed inputs do not crash', () => {
    const badSeeds: unknown[] = [NaN, Infinity, -Infinity, -1, 2.5, 1e20, undefined, null, 'abc', {}];
    for (const seed of badSeeds) {
      const timeline = quickMechTimeline(seed as number);
      expect(timeline.length).toBeGreaterThan(0);
      for (const event of timeline) {
        expect(Number.isFinite(event.warnAt)).toBe(true);
        expect(Number.isFinite(event.at)).toBe(true);
        expect(Number.isFinite(event.end)).toBe(true);
        expect(event.end).toBeLessThanOrEqual(QUICK_MECH.matchSeconds);
      }
      const state = createQuickMechState(seed as number);
      expect(state.timeline).toEqual(timeline);
      expect(() => stepQuickMechanics(state, NaN, NaN)).not.toThrow();
      expect(state.phase).toBe('idle');
      expect(Array.isArray(state.timeline)).toBe(true);
      expect(state.modifiers.code).toBeNull();
    }

    const state = createQuickMechState(42);
    const first = state.timeline[0];
    const wall = eventOf(state.timeline, 'WG');
    expect(() => stepQuickMechanics(state, first.warnAt, 0)).not.toThrow();
    expect(state.phase).toBe('warning');
    expect(() => stepQuickMechanics(state, Infinity, Infinity)).not.toThrow();
    expect(state.phase).toBe('warning');
    expect(() => stepQuickMechanics(state, -10, -5)).not.toThrow();
    // Negative time clamps to 0, which is before the first warning.
    expect(state.phase).toBe('idle');
    stepQuickMechanics(state, first.warnAt, 0);
    expect(state.phase).toBe('warning');
    expect(() => stepQuickMechanics(null as unknown as QuickMechState, 1, 0.016)).not.toThrow();
    expect(() => stepQuickMechanics({} as unknown as QuickMechState, 1, 0.016)).not.toThrow();

    // Bad elapsed values and bad state inputs are safe.
    expect(quickMechGapCentre(wall, NaN)).toBe(wall.x);
    expect(quickMechGapWidth(wall, -5)).toBe(wall.gap);
    expect(quickMechGapWidth(wall, NaN, 99)).toBe(0);
    expect(quickMechMirrorFlip(first, NaN)).toBe(0);
    expect(quickMechMirrorFlipped(first, -1)).toBe(false);
    expect(quickMechLaserX(first, NaN)).toBe(0);
    expect(quickMechFanAngle(first, NaN)).toBe(0);
    expect(quickMechSplitProgress(first, NaN)).toBe(0);
    expect(quickMechShrinkProgress(first, NaN)).toBe(0);
    expect(quickMechPhaseOf(first, NaN)).toBe('idle');
    expect(quickMechSpeedFactorAt(null as unknown as QuickMechState, 500)).toBe(1);
    expect(quickMechBlocksWalls(null as unknown as QuickMechState)).toBe(false);
  });
});
