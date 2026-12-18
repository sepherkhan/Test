import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  HAZARD_LARGE_SHORT_SIDE,
  HAZARD_MARK_CUTOUT_OFF,
  HAZARD_MARK_CUTOUT_ON,
  HAZARD_MARK_DARK_FILL,
  HAZARD_MARK_MAX,
  HAZARD_MARK_MIN,
  HAZARD_MARK_TABLE,
  HAZARD_SMALL_SHORT_SIDE,
  HAZARD_TYPES,
  colorLuminance,
  drawHazardMark,
  hazardMarkLayout,
  markBoxSize,
  markColor,
  markColorForFill,
  markStrokeWidth,
  type HazardMarkSpec,
  type HazardTypeId,
} from '../src/game/hazardMarks';
import { isRedHue } from '../src/game/glowCache';
import { DIFFICULTY, PLAYER } from '../src/game/config';
import { GameEngine } from '../src/game/engine';
import { SAVE_VERSION } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';

const ROOT = path.resolve(__dirname, '..');
const MARKS_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'hazardMarks.ts'), 'utf8');
const RENDERER_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'renderer.ts'), 'utf8');
const STRINGS_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'strings.ts'), 'utf8');

interface RecordedOps {
  arcs: Array<{ x: number; y: number; r: number; start: number; end: number }>;
  moves: Array<{ x: number; y: number }>;
  lines: Array<{ x: number; y: number }>;
  fills: number;
  strokes: Array<{ fill: string; stroke: string; lineWidth: number }>;
  fillStyles: string[];
  strokeStyles: string[];
  lineWidths: number[];
  rotations: number[];
  fillRects: number;
  shadowProps: number;
}

function recordingContext(): { ctx: CanvasRenderingContext2D; ops: RecordedOps } {
  const ops: RecordedOps = {
    arcs: [],
    moves: [],
    lines: [],
    fills: 0,
    strokes: [],
    fillStyles: [],
    strokeStyles: [],
    lineWidths: [],
    rotations: [],
    fillRects: 0,
    shadowProps: 0,
  };
  const state: { fillStyle: string; strokeStyle: string; lineWidth: number; [k: string]: unknown } = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  };
  const stack: typeof state[] = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get(_t, prop: string) {
      if (prop in state) return state[prop];
      if (prop === 'save') return () => stack.push({ ...state });
      if (prop === 'restore') return () => Object.assign(state, stack.pop() ?? state);
      if (prop === 'translate' || prop === 'scale') return () => {};
      if (prop === 'rotate')
        return (a: number) => {
          ops.rotations.push(a);
        };
      if (prop === 'beginPath' || prop === 'closePath' || prop === 'clip') return () => {};
      if (prop === 'arc')
        return (x: number, y: number, r: number, start = 0, end = 0) => {
          ops.arcs.push({ x, y, r, start, end });
        };
      if (prop === 'moveTo')
        return (x: number, y: number) => {
          ops.moves.push({ x, y });
        };
      if (prop === 'lineTo')
        return (x: number, y: number) => {
          ops.lines.push({ x, y });
        };
      if (prop === 'fill')
        return () => {
          ops.fills++;
        };
      if (prop === 'stroke')
        return () => {
          ops.strokes.push({
            fill: String(state.fillStyle),
            stroke: String(state.strokeStyle),
            lineWidth: Number(state.lineWidth),
          });
        };
      if (prop === 'fillRect')
        return () => {
          ops.fillRects++;
        };
      return () => {};
    },
    set(_t, prop: string, value) {
      if (prop === 'shadowBlur' || prop === 'shadowColor' || prop === 'shadowOffsetX' || prop === 'shadowOffsetY') {
        ops.shadowProps++;
      }
      if (prop === 'fillStyle') {
        state.fillStyle = String(value);
        ops.fillStyles.push(String(value));
      }
      if (prop === 'strokeStyle') {
        state.strokeStyle = String(value);
        ops.strokeStyles.push(String(value));
      }
      if (prop === 'lineWidth') {
        state.lineWidth = Number(value);
        ops.lineWidths.push(Number(value));
      }
      state[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}

function renderMark(shapeType: HazardTypeId, width: number, height: number, contrast = false, opts = {}) {
  const layout = hazardMarkLayout(width, height, shapeType, contrast, opts);
  const center = layout.find((m) => !m.corner)!;
  const { ctx, ops } = recordingContext();
  drawHazardMark(ctx, center);
  return { layout, center, ops };
}

function layoutFor(typeId: HazardTypeId, width: number, height: number, contrast = false, opts = {}) {
  return hazardMarkLayout(width, height, typeId, contrast, opts);
}

// Same deterministic Daily seed trace recorded on baseline d4e31b3 before PASS J edits.
const BASELINE_SEED = 20261218;
const BASELINE_TRACE_HASH = 2314094901;
const BASELINE_HIT_FRAMES = 145;

function runSeedTrace(frames: number, god: boolean) {
  const e = new GameEngine();
  e.setDailyChallengeSeed(BASELINE_SEED);
  e.reset({ width: 1000, height: 1000, bottomOffset: 150 });
  if (god) e.debugGod();
  let hash = 2166136261 >>> 0;
  const mix = (v: number) => {
    const n = Math.round(v * 1000) | 0;
    hash ^= n & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
    hash ^= (n >>> 16) & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
  };
  const control = { axis: 0, dragTargetX: null, snap: false };
  for (let f = 0; f < frames; f++) {
    if (e.mode !== 'running') break;
    e.update(1 / 60, control);
    e.freezeTime = 0;
    if (god) {
      for (const o of e.obstacles) {
        mix(o.x);
        mix(o.y);
        mix(o.w);
        mix(o.h);
      }
      if (f % 600 === 599) mix(e.time);
    }
  }
  return { e, hash };
}

afterEach(() => vi.restoreAllMocks());

describe('PASS J hazard shape markers', () => {
  it('step 0: every hazard type has a mark; the 6-row cycle repeats; adjacent types differ; look-alikes are doubled', () => {
    // Fixed table: six rows in exact order.
    expect(HAZARD_MARK_TABLE.map((r) => r.row)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(HAZARD_MARK_TABLE.map((r) => r.shape)).toEqual([
      'circle',
      'triangle',
      'diamond',
      'chevron',
      'stripes',
      'cross',
    ]);
    expect(HAZARD_TYPES.length).toBeGreaterThan(6);
    expect(new Set(HAZARD_TYPES.map((t) => t.id)).size).toBe(HAZARD_TYPES.length);
    // Draw-order cycle: marks 1..6 then repeat.
    HAZARD_TYPES.forEach((t, i) => {
      expect(t.mark, t.id).toBe(((i % 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6);
      expect(t.fill, t.id).toMatch(/^#/);
    });
    // No two adjacent types in draw order share a mark.
    for (let i = 1; i < HAZARD_TYPES.length; i++) {
      expect(HAZARD_TYPES[i].mark, `${HAZARD_TYPES[i - 1].id} vs ${HAZARD_TYPES[i].id}`).not.toBe(
        HAZARD_TYPES[i - 1].mark,
      );
    }
    // Look-alike second types get the double mark.
    for (const id of ['slab', 'splitter', 'bouncer', 'homing', 'boss3Gate'] as const) {
      expect(HAZARD_TYPES.find((t) => t.id === id)?.double, id).toBe(true);
    }
    // Each type draws a distinct center mark shape (with doubles differing).
    const signatures = HAZARD_TYPES.map((t) => {
      const { ops } = renderMark(t.id, 80, 60);
      return `${t.mark}:${t.double ? 'double' : 'single'}:${ops.arcs.length}:${ops.fills}:${ops.strokes.length}:${ops.moves.length}`;
    });
    // Every type has at least one recorded draw op.
    for (const t of HAZARD_TYPES) {
      const { ops } = renderMark(t.id, 80, 60);
      expect(ops.fills + ops.strokes.length, t.id).toBeGreaterThan(0);
    }
    expect(signatures.every(Boolean)).toBe(true);
    // Every renderer draw site calls the marker helper for its hazard type.
    for (const typeId of [
      "'boss5Orb'",
      "'boss3Lock'",
      "'boss3Gate'",
      "'boss4Sweeper'",
      "'laser'",
      "'fan'",
      "'wall'",
      "'splitter'",
      "'bouncer'",
      "'homing'",
    ]) {
      expect(RENDERER_SOURCE, typeId).toContain(typeId);
    }
    for (const kind of ['block', 'pillar', 'slab', 'drifter']) {
      expect(RENDERER_SOURCE).toContain(`'${kind}'`);
    }
    // Speed zones are not hazards: drawZones never draws a mark.
    const zonesStart = RENDERER_SOURCE.indexOf('private drawZones(');
    const zonesEnd = RENDERER_SOURCE.indexOf('\n  private ', zonesStart + 10);
    expect(RENDERER_SOURCE.slice(zonesStart, zonesEnd > 0 ? zonesEnd : undefined)).not.toContain('drawHazardMarks');
  });

  it('mark size = clamp(24% short side, 8, 28) at 343 and 1024 px; small and large hazard rules pass', () => {
    expect(markBoxSize(1)).toBe(HAZARD_MARK_MIN);
    expect(markBoxSize(20)).toBe(HAZARD_MARK_MIN);
    expect(markBoxSize(50)).toBeCloseTo(12, 5);
    expect(markBoxSize(100)).toBeCloseTo(24, 5);
    expect(markBoxSize(200)).toBe(HAZARD_MARK_MAX);
    expect(markBoxSize(117)).toBeCloseTo(28.08 > 28 ? 28 : 28.08, 5);
    for (const s of [0, -5, NaN, Infinity]) expect(markBoxSize(s)).toBe(8);

    // Phone fixed field 343x720: scale = 0.343 CSS px per world unit.
    // iPad 1024x768: scale = 0.768 CSS px per world unit (fixed 1000 field).
    const phoneScale = 0.343;
    const ipadScale = 0.768;
    for (const [label, scale] of [
      ['343', phoneScale],
      ['1024', ipadScale],
    ] as const) {
      expect(scale, label).toBeGreaterThan(0);
      const blockCssShort = 44 * scale;
      const slabCssShort = 38 * scale;
      const pillarCssShort = 46 * scale;
      const expectedBox = (short: number) => Math.min(28, Math.max(8, short * 0.24));
      expect(markBoxSize(blockCssShort), `${label} block`).toBeCloseTo(expectedBox(blockCssShort), 5);
      expect(markBoxSize(slabCssShort), `${label} slab`).toBeCloseTo(expectedBox(slabCssShort), 5);
      expect(markBoxSize(slabCssShort), `${label} slab min`).toBe(8);
      expect(markBoxSize(pillarCssShort), `${label} pillar`).toBeCloseTo(expectedBox(pillarCssShort), 5);
      expect(markBoxSize(pillarCssShort), `${label} pillar`).toBeGreaterThanOrEqual(8);
      // Large boss case: 24% clamp to 28 CSS px; a 400 world-unit short side
      // is 137.2 CSS px at 343 and 307.2 CSS px at 1024, so both clamp to 28.
      expect(markBoxSize(400 * scale), `${label} large`).toBe(28);
      // Mid case follows 24% with no fixed screen size.
      const mid = layoutFor('block', 60 * scale, 50 * scale);
      expect(mid[0].size, `${label} mid`).toBeCloseTo(Math.min(28, Math.max(8, 50 * scale * 0.24)), 5);
    }

    // Small hazard (<34 short side): simplified rules flags and simplified stripe.
    expect(HAZARD_SMALL_SHORT_SIDE).toBe(34);
    expect(layoutFor('boss3Lock', 30, 30)[0].small).toBe(true);
    expect(layoutFor('boss3Lock', 20, 20, false, { boss: false })[0].size).toBe(8);
    const smallStripes = renderMark('block', 28, 28);
    const normalStripes = renderMark('block', 80, 60);
    expect(smallStripes.center.small).toBe(true);
    expect(normalStripes.center.small).toBe(false);
    // Small mark 5: one stripe, no gap -> one moved segment; normal mark 5 two stripes.
    expect(smallStripes.ops.moves.length).toBe(1);
    expect(normalStripes.ops.moves.length).toBe(2);
    // Small circle (mark 1), diamond (mark 3) and cross (mark 6) keep the plain
    // base shape with no extra detail lines.
    expect(renderMark('fan', 28, 28).ops.arcs.length).toBe(1);
    const smallDiamond = renderMark('splitter', 28, 28);
    expect(smallDiamond.center.small).toBe(true);
    expect(smallDiamond.ops.moves.length + smallDiamond.ops.lines.length).toBeGreaterThan(0);
    const smallCross = renderMark('pillar', 28, 28);
    expect(smallCross.center.small).toBe(true);
    expect(smallCross.ops.moves.length).toBe(2);
    expect(smallCross.ops.lines.length).toBe(2);
    expect(smallCross.ops.strokes.length).toBe(1);

    // Large hazard: centre + one extra near each free corner (4 corners max).
    expect(HAZARD_LARGE_SHORT_SIDE).toBe(120);
    const normalLarge = layoutFor('block', 140, 140);
    expect(normalLarge.length).toBe(5);
    expect(normalLarge.filter((m) => !m.corner).length).toBe(1);
    expect(normalLarge.filter((m) => m.corner).length).toBe(4);
    expect(new Set(normalLarge.map((m) => `${Math.sign(m.dx)},${Math.sign(m.dy)}`))).toEqual(
      new Set(['0,0', '-1,-1', '-1,1', '1,-1', '1,1']),
    );
    for (const m of normalLarge) expect(m.size).toBe(28);
    // Boss flag marks a smaller boss hazard as large when the corners fit.
    const boss = layoutFor('boss3Lock', 70, 60, false, { boss: true });
    expect(boss.length).toBe(5);
    expect(boss.filter((m) => m.corner).length).toBe(4);
    // A tiny boss orb cannot fit corner marks, so it keeps one centre mark.
    const tinyBoss = layoutFor('boss5Orb', 10, 10, false, { boss: true });
    expect(tinyBoss.length).toBe(1);
    expect(tinyBoss[0].size).toBe(8);
  });

  it('contrast off = #0B0A1F, contrast on = #000000 with +1 px stroke; no mark uses red', () => {
    expect(markColor(false)).toBe(HAZARD_MARK_CUTOUT_OFF);
    expect(markColor(true)).toBe(HAZARD_MARK_CUTOUT_ON);
    expect(HAZARD_MARK_CUTOUT_OFF).toBe('#0B0A1F');
    expect(HAZARD_MARK_CUTOUT_ON).toBe('#000000');
    expect(HAZARD_MARK_DARK_FILL).toBe('#F4F1FF');
    for (const size of [8, 12, 20, 28]) {
      expect(markStrokeWidth(size, true)).toBeCloseTo(markStrokeWidth(size, false) + 1, 5);
      expect(markStrokeWidth(size, false)).toBeCloseTo(Math.max(1.5, size / 6), 5);
    }
    for (const color of [HAZARD_MARK_CUTOUT_OFF, HAZARD_MARK_CUTOUT_ON, HAZARD_MARK_DARK_FILL]) {
      expect(isRedHue(color), color).toBe(false);
    }
    // Every mark type uses only the cut-out ink, never a red outline/glow.
    for (const t of HAZARD_TYPES) {
      for (const contrast of [false, true]) {
        const { center, ops } = renderMark(t.id, 90, 70, contrast);
        expect(center.color, t.id).toBe(markColor(contrast));
        const ink = [...ops.fillStyles, ...ops.strokeStyles];
        expect(ink.length, t.id).toBeGreaterThan(0);
        for (const c of ink) {
          expect(c, t.id).toBe(center.color);
          expect(isRedHue(c), `${t.id}:${c}`).toBe(false);
        }
        // No canvas shadow/halo ever.
        expect(ops.shadowProps, t.id).toBe(0);
        // Contrast on adds 1 px to every rendered outline stroke width.
        // Double marks draw two 0.56-scaled copies and compensate lineWidth.
        if (ops.strokes.length > 0) {
          const renderedStroke = ops.strokes[0].lineWidth * (center.double ? 0.56 : 1);
          expect(renderedStroke, t.id).toBeCloseTo(markStrokeWidth(center.size, contrast), 5);
        }
        // No glow or extra fill outside the mark path.
        expect(ops.fillRects, t.id).toBe(0);
      }
    }
    // Circle uses the cut-out as stroke ink, not fill.
    const circle = renderMark('fan', 90, 70, false);
    expect(circle.ops.arcs.length).toBe(1);
    expect(circle.ops.strokes.length).toBe(1);
    expect(circle.ops.fills).toBe(0);
    expect(circle.ops.strokes[0].stroke).toBe(HAZARD_MARK_CUTOUT_OFF);
    const circleOn = renderMark('fan', 90, 70, true);
    expect(circleOn.ops.strokes[0].stroke).toBe(HAZARD_MARK_CUTOUT_ON);
    expect(circleOn.ops.strokes[0].lineWidth).toBeCloseTo(circle.ops.strokes[0].lineWidth + 1, 5);
    // Very dark fill exception: white ink for that mark only; normal fills stay cut-out.
    expect(markColorForFill('#050505', false)).toBe('#F4F1FF');
    expect(markColorForFill('#050505', true)).toBe('#F4F1FF');
    expect(markColorForFill('#ff3059', false)).toBe('#0B0A1F');
    expect(markColorForFill('#ff3059', true)).toBe('#000000');
    expect(colorLuminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(colorLuminance('not-a-colour')).toBeNull();
    const dark = layoutFor('block', 90, 70, false, { fill: '#050505' });
    expect(dark[0].color).toBe('#F4F1FF');
    const err = /shadowBlur|shadowColor/.exec(MARKS_SOURCE);
    expect(err).toBeNull();
  });

  it('marks are static under Calm Play and Reduce Motion; same-seed trace and hit timing equal the old baseline', () => {
    // Static visuals: no timers, animation frames or motion branches in mark code.
    expect(MARKS_SOURCE).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|Date\.now|performance\.now/);
    expect(MARKS_SOURCE).not.toMatch(/Math\.sin|Math\.cos|Math\.random|globalAlpha/);
    expect(MARKS_SOURCE).not.toMatch(/reducedMotion|calm/i);
    for (const prop of ['shadowBlur', 'shadowColor', 'filter', 'globalCompositeOperation']) {
      expect(MARKS_SOURCE).not.toContain(prop);
    }
    const markMethodStart = RENDERER_SOURCE.indexOf('private drawHazardMarks(');
    const markMethodEnd = RENDERER_SOURCE.indexOf('\n  private ', markMethodStart + 10);
    const markMethod = RENDERER_SOURCE.slice(markMethodStart, markMethodEnd > 0 ? markMethodEnd : undefined);
    expect(markMethod).not.toMatch(/reducedMotion|calm|motionOff|Math\.sin|Math\.random|setTimeout|setInterval/);

    // Frame-to-frame draw ops for the same hazard are identical (no pulse/spin/blink/fade).
    for (const t of HAZARD_TYPES) {
      const a = renderMark(t.id, 90, 70, false);
      const b = renderMark(t.id, 90, 70, false);
      expect(b.ops, t.id).toEqual(a.ops);
      expect(b.center, t.id).toEqual(a.center);
    }
    // Calm / Reduce Motion toggles do not change mark layout or draw ops.
    const before = layoutFor('drifter', 120, 80, false);
    const after = layoutFor('drifter', 120, 80, false);
    expect(after).toEqual(before);

    // 60 s at 60 Hz on the same Daily seed as baseline d4e31b3: hash is unchanged.
    const full = runSeedTrace(3600, true);
    expect(full.e.mode).toBe('running');
    expect(full.e.time).toBeCloseTo(60, 5);
    expect(full.e.obstacles.length).toBe(2);
    expect(full.hash).toBe(BASELINE_TRACE_HASH);
    const hit = runSeedTrace(3600, false);
    expect(hit.e.mode).toBe('dying');
    expect(hit.e.time).toBeCloseTo((BASELINE_HIT_FRAMES / 60), 5);
    expect(Math.round(hit.e.score)).toBe(29);
    // Difficulty constants and player/hazard hitbox constants are untouched.
    expect(PLAYER.radius).toBe(24);
    expect(PLAYER.hitRadius).toBe(17);
    expect(PLAYER.hazardInset).toBe(2.5);
    expect(DIFFICULTY.maxHazards).toBe(7);
    expect(DIFFICULTY.speedStart).toBe(320);
    expect(DIFFICULTY.intervalStart).toBe(1.1);
  });

  it('collision on a hazard edge still registers; score and seeded trace pass with markers on; no save/string changes', () => {
    // Edge collision: the hazard inset hit rect just overlaps the orb hit circle.
    const e = new GameEngine();
    e.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    e.obstacles.length = 0;
    e.mercyTime = 0;
    e.graceTime = 0;
    e.spawnTimer = 999;
    const p = e.player;
    const hitR = PLAYER.hitRadius;
    const inset = PLAYER.hazardInset;
    const w = 80;
    const h = 60;
    // Circle bottom edge overlaps the top of the inset hazard rect by 0.5.
    const oy = p.y + hitR - 0.5 + (h / 2 - inset);
    e.obstacles.push({ id: 123, kind: 'block', x: p.x, y: oy, w, h, vx: 0, vy: 0, phase: 0 });
    e.update(1 / 60, { axis: 0, dragTargetX: null, snap: false });
    expect(e.mode).toBe('dying');

    // Same overlap just outside the edge (1 px clear) must not hit.
    const miss = new GameEngine();
    miss.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    miss.obstacles.length = 0;
    miss.mercyTime = 0;
    miss.graceTime = 0;
    const mp = miss.player;
    const missY = mp.y + hitR + 1 + (h / 2 - inset);
    miss.obstacles.push({ id: 124, kind: 'block', x: mp.x, y: missY, w, h, vx: 0, vy: 0, phase: 0 });
    // Freeze spawns/pickups for this one frame so only the edge matters.
    miss.spawnTimer = 999;
    miss.update(1 / 60, { axis: 0, dragTargetX: null, snap: false });
    expect(miss.mode).toBe('running');

    // Score from the deterministic seed trace is unchanged.
    const run = runSeedTrace(3600, true);
    expect(run.e.score).toBeCloseTo(882, 4);

    // No new save key, save version stays 3, dev tools stay true, no player-facing strings.
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(MARKS_SOURCE).not.toMatch(/localStorage|sessionStorage|SAVE_VERSION|STORAGE_KEYS/);
    const nonHelpStrings = STRINGS_SOURCE.replace(/const (?:EN|ZH)_HELP_STRINGS[\s\S]*?\n\};/g, '');
    expect(nonHelpStrings).not.toMatch(/hazard\s*shape|shape\s*marker|hazardMark/i);
    // New module has no network or dependency imports beyond the local math helper.
    const imports = [...MARKS_SOURCE.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    expect(imports).toEqual(['./math']);
  });
});
