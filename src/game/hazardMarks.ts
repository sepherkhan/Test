/**
 * PASS J item 2 — hazard shape markers.
 *
 * Always on. No setting, no save key, no player-facing text and no timers.
 * Marks are static vector cut-outs drawn after the hazard fill, inside the same
 * canvas transform. They never touch hitboxes, collision, speed or spawn rate.
 *
 * Step 0 inventory — every hazard type in renderer draw order with its current
 * fill colour and the mark row assigned from the fixed table:
 *
 * | # | Hazard type (draw code)                  | Current fill colour                       | Mark row |
 * |---|------------------------------------------|-------------------------------------------|----------|
 * | 1 | Fan FN (drawFans)                        | Amber gradient #FFDC8C -> #FF5A3C         | 1 circle |
 * | 2 | Wall WG/DG/DR/ST/MG/CG/MF (drawWalls;    | Red slab gradient #ff8296 -> #8a0b2b      | 2 triangle |
 * |   | boss 4 gates and boss 5 walls reuse it)  |                                           |          |
 * | 3 | Boss 5 orb (drawBoss5)                   | Pink #FF3EA5                              | 3 diamond |
 * | 4 | Boss 4 sweeper (drawBoss4Sweepers)       | Orange #FFB84D                            | 4 chevron |
 * | 5 | Block obstacle (drawObstacles)           | Red gradient #ff8296 -> #8a0b2b           | 5 stripes |
 * | 6 | Pillar obstacle (drawObstacles)          | Red gradient #ff8296 -> #8a0b2b           | 6 cross |
 * | 7 | Slab obstacle (drawObstacles)            | Red gradient #ff8296 -> #8a0b2b           | 1 circle, double |
 * | 8 | Drifter obstacle (drawObstacles)         | Pink gradient #ff9be4 -> #7c0b3c          | 2 triangle |
 * | 9 | Splitter SP (drawSplitters)              | Red slab gradient #ff8296 -> #8a0b2b      | 3 diamond, double |
 * | 10| Bouncer BN (drawBouncers)                | Red block gradient #ff8296 -> #8a0b2b     | 4 chevron, double |
 * | 11| Homing HM (drawHomings)                  | Red pillar gradient #ff8296 -> #8a0b2b    | 5 stripes, double |
 * | 12| Laser LS (drawLasers)                    | Amber/white beam rgba(255,245,210,0.95)   | 6 cross |
 * | 13| Boss 3 lock (drawBoss3Hazards)           | Gold #FFD36B                              | 1 circle |
 * | 14| Boss 3 gate (drawBoss3Hazards)           | Gold #FFD36B with cyan #35F2FF outline    | 2 triangle, double |
 *
 * More than 6 types: the cycle repeats from row 1 after row 6. Adjacent types
 * never share a mark row. Look-alike second types get a double mark: slab looks
 * like wall (both use the slab sprite), splitter reuses the slab sprite, bouncer
 * reuses the block sprite, homing reuses the pillar sprite, and the boss 3 gate
 * is the same gold block as the boss 3 lock with a cyan outline.
 * Speed zones (SZ) are speed boosts with no damage hitbox, so they are not a
 * hazard type and have no mark.
 */

import { clamp } from './math';

export type HazardMarkShape = 'circle' | 'triangle' | 'diamond' | 'chevron' | 'stripes' | 'cross';

export type HazardTypeId =
  | 'fan'
  | 'wall'
  | 'boss5Orb'
  | 'boss4Sweeper'
  | 'block'
  | 'pillar'
  | 'slab'
  | 'drifter'
  | 'splitter'
  | 'bouncer'
  | 'homing'
  | 'laser'
  | 'boss3Lock'
  | 'boss3Gate';

export interface HazardMarkTableRow {
  /** 1..6 fixed row in the brief table. */
  row: 1 | 2 | 3 | 4 | 5 | 6;
  shape: HazardMarkShape;
  label: string;
  /** Table size at the 14 px reference mark box. */
  width: number;
  height: number;
}

export const HAZARD_MARK_TABLE: readonly HazardMarkTableRow[] = Object.freeze([
  { row: 1, shape: 'circle', label: 'Circle outline', width: 10, height: 10 },
  { row: 2, shape: 'triangle', label: 'Triangle, point up', width: 14, height: 12 },
  { row: 3, shape: 'diamond', label: 'Diamond', width: 12, height: 12 },
  { row: 4, shape: 'chevron', label: 'Chevron, point up', width: 12, height: 10 },
  { row: 5, shape: 'stripes', label: 'Two stripes, 45 deg', width: 14, height: 2 },
  { row: 6, shape: 'cross', label: 'Cross (X)', width: 12, height: 2 },
]);

export interface HazardTypeDef {
  id: HazardTypeId;
  name: string;
  /** Current fill colour in the draw code (never changed by this pass). */
  fill: string;
  drawCode: string;
  /** Fixed table row (1..6). */
  mark: 1 | 2 | 3 | 4 | 5 | 6;
  /** Look-alike second type gets two marks. */
  double: boolean;
}

export const HAZARD_TYPES: readonly HazardTypeDef[] = Object.freeze([
  { id: 'fan', name: 'Fan FN', fill: '#FFB84D', drawCode: 'drawFans', mark: 1, double: false },
  { id: 'wall', name: 'Wall', fill: '#ff3059', drawCode: 'drawWalls', mark: 2, double: false },
  { id: 'boss5Orb', name: 'Boss 5 orb', fill: '#FF3EA5', drawCode: 'drawBoss5', mark: 3, double: false },
  { id: 'boss4Sweeper', name: 'Boss 4 sweeper', fill: '#FFB84D', drawCode: 'drawBoss4Sweepers', mark: 4, double: false },
  { id: 'block', name: 'Block obstacle', fill: '#ff3059', drawCode: 'drawObstacles', mark: 5, double: false },
  { id: 'pillar', name: 'Pillar obstacle', fill: '#ff3059', drawCode: 'drawObstacles', mark: 6, double: false },
  { id: 'slab', name: 'Slab obstacle', fill: '#ff3059', drawCode: 'drawObstacles', mark: 1, double: true },
  { id: 'drifter', name: 'Drifter obstacle', fill: '#ff2d8a', drawCode: 'drawObstacles', mark: 2, double: false },
  { id: 'splitter', name: 'Splitter SP', fill: '#ff3059', drawCode: 'drawSplitters', mark: 3, double: true },
  { id: 'bouncer', name: 'Bouncer BN', fill: '#ff3059', drawCode: 'drawBouncers', mark: 4, double: true },
  { id: 'homing', name: 'Homing HM', fill: '#ff3059', drawCode: 'drawHomings', mark: 5, double: true },
  { id: 'laser', name: 'Laser LS', fill: '#FFF5D2', drawCode: 'drawLasers', mark: 6, double: false },
  { id: 'boss3Lock', name: 'Boss 3 lock', fill: '#FFD36B', drawCode: 'drawBoss3Hazards', mark: 1, double: false },
  { id: 'boss3Gate', name: 'Boss 3 gate', fill: '#FFD36B', drawCode: 'drawBoss3Hazards', mark: 2, double: true },
]);

/** Cut-out colour with higher contrast OFF. No halo, no shadow. */
export const HAZARD_MARK_CUTOUT_OFF = '#0B0A1F';
/** Cut-out colour with higher contrast ON; stroke also gains 1 px. */
export const HAZARD_MARK_CUTOUT_ON = '#000000';
/** Brief exception for a very dark hazard fill only; no current fill needs it. */
export const HAZARD_MARK_DARK_FILL = '#F4F1FF';

/** Minimum mark box in CSS px (a small hazard never goes under this). */
export const HAZARD_MARK_MIN = 8;
/** Maximum mark box in CSS px (large hazards and bosses stop here). */
export const HAZARD_MARK_MAX = 28;
/** The fixed table dimensions are drawn for a 14 px reference mark box. */
const MARK_REFERENCE_BOX = 14;
/** Below this short side, the small-hazard simplifications apply. */
export const HAZARD_SMALL_SHORT_SIDE = 34;
/** Above this short side, a hazard is large and gets corner marks. */
export const HAZARD_LARGE_SHORT_SIDE = 120;

/** Mark box = clamp(24% of the hazard's short side, 8 px, 28 px). */
export function markBoxSize(shortSide: number): number {
  if (!Number.isFinite(shortSide) || shortSide <= 0) return HAZARD_MARK_MIN;
  return clamp(shortSide * 0.24, HAZARD_MARK_MIN, HAZARD_MARK_MAX);
}

/** Stroke = max(1.5 px, size / 6); contrast ON adds 1 px. */
export function markStrokeWidth(size: number, contrast: boolean): number {
  return Math.max(1.5, size / 6) + (contrast ? 1 : 0);
}

/** Cut-out colour for the current contrast setting. */
export function markColor(contrast: boolean): string {
  return contrast ? HAZARD_MARK_CUTOUT_ON : HAZARD_MARK_CUTOUT_OFF;
}

function parseColorRgb(color: string): [number, number, number] | null {
  const s = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

/** Relative luminance (0..1) of a hex/rgb colour; null when unparsed. */
export function colorLuminance(color: string): number | null {
  const rgb = parseColorRgb(color);
  if (!rgb) return null;
  const lin = rgb.map((v) => {
    const c = Math.max(0, Math.min(255, v)) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/**
 * Cut-out must read on the brightest fill. If a fill is very dark, this mark
 * alone switches to #F4F1FF (brief exception; noted here in code). None of the
 * current hazard fills are dark enough to trigger it.
 */
export function markColorForFill(fill: string | undefined, contrast: boolean): string {
  if (fill) {
    const lum = colorLuminance(fill);
    if (lum !== null && lum < 0.055) return HAZARD_MARK_DARK_FILL;
  }
  return markColor(contrast);
}

export interface HazardMarkSpec {
  typeId: HazardTypeId;
  row: 1 | 2 | 3 | 4 | 5 | 6;
  shape: HazardMarkShape;
  /** Offset from the hazard centre, in the same units as the layout input. */
  dx: number;
  dy: number;
  /** Mark box size. */
  size: number;
  strokeWidth: number;
  color: string;
  double: boolean;
  small: boolean;
  corner: boolean;
}

export interface HazardMarkOptions {
  /** Bosses always use the large-hazard corner marks. */
  boss?: boolean;
  /** Hazard fill colour, used only for the very-dark-fill readability check. */
  fill?: string;
}

/**
 * Mark placements for one hazard, in CSS pixels relative to the hazard centre.
 * Callers pass the hazard's drawn width and height in CSS pixels (world size
 * times the renderer's CSS-per-world scale).
 */
export function hazardMarkLayout(
  width: number,
  height: number,
  typeId: HazardTypeId,
  contrast: boolean,
  options: HazardMarkOptions = {},
): HazardMarkSpec[] {
  const def = HAZARD_TYPES.find((t) => t.id === typeId);
  if (!def) return [];
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const shortSide = Math.min(w, h);
  const size = markBoxSize(shortSide);
  const strokeWidth = markStrokeWidth(size, contrast);
  const color = markColorForFill(options.fill ?? def.fill, contrast);
  const small = shortSide < HAZARD_SMALL_SHORT_SIDE;
  const large = shortSide > HAZARD_LARGE_SHORT_SIDE || options.boss === true;
  const shape = HAZARD_MARK_TABLE[def.mark - 1].shape;
  const base = {
    typeId,
    row: def.mark,
    shape,
    size,
    strokeWidth,
    color,
    double: def.double,
    small,
  };
  const marks: HazardMarkSpec[] = [{ ...base, dx: 0, dy: 0, corner: false }];
  if (!large) return marks;

  // Large hazards: the centre mark plus one extra mark near each free corner,
  // up to 4 corner marks. A corner is free when the mark box fits inside it.
  const inset = Math.max(size * 0.7, 3);
  const cornerDx = w / 2 - inset;
  const cornerDy = h / 2 - inset;
  if (cornerDx >= size * 0.5 && cornerDy >= size * 0.5) {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        marks.push({ ...base, dx: sx * cornerDx, dy: sy * cornerDy, corner: true });
      }
    }
  }
  return marks;
}

/**
 * Draw one mark at its placement. Coordinates are relative to the hazard centre
 * in the context's current mark space (CSS pixels).
 */
export function drawHazardMark(ctx: CanvasRenderingContext2D, mark: HazardMarkSpec): void {
  ctx.save();
  ctx.translate(mark.dx, mark.dy);
  ctx.fillStyle = mark.color;
  ctx.strokeStyle = mark.color;
  ctx.lineJoin = 'round';
  const copies = mark.double ? [-0.24, 0.24] : [0];
  const copyScale = mark.double ? 0.56 : 1;
  for (const offset of copies) {
    ctx.save();
    ctx.translate(offset * mark.size, 0);
    ctx.scale(copyScale, copyScale);
    drawMarkShape(ctx, mark, mark.strokeWidth / copyScale);
    ctx.restore();
  }
  ctx.restore();
}

function drawMarkShape(ctx: CanvasRenderingContext2D, mark: HazardMarkSpec, strokeWidth: number): void {
  const k = mark.size / MARK_REFERENCE_BOX;
  const shape = mark.shape;
  if (shape === 'circle') {
    // Circle outline: 10 px diameter at the reference box. No inner detail lines.
    ctx.lineWidth = strokeWidth;
    ctx.beginPath();
    ctx.arc(0, 0, 5 * k, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  if (shape === 'triangle') {
    // Triangle, point up: 14 x 12 at the reference box.
    ctx.beginPath();
    ctx.moveTo(0, -6 * k);
    ctx.lineTo(7 * k, 6 * k);
    ctx.lineTo(-7 * k, 6 * k);
    ctx.closePath();
    ctx.fill();
    return;
  }
  if (shape === 'diamond') {
    // Diamond: 12 x 12. Small hazards draw no detail lines beyond the shape.
    ctx.beginPath();
    ctx.moveTo(0, -6 * k);
    ctx.lineTo(6 * k, 0);
    ctx.lineTo(0, 6 * k);
    ctx.lineTo(-6 * k, 0);
    ctx.closePath();
    ctx.fill();
    return;
  }
  if (shape === 'chevron') {
    // Chevron, point up: 12 x 10.
    ctx.beginPath();
    ctx.moveTo(0, -5 * k);
    ctx.lineTo(6 * k, 1 * k);
    ctx.lineTo(6 * k, 5 * k);
    ctx.lineTo(0, -1 * k);
    ctx.lineTo(-6 * k, 5 * k);
    ctx.lineTo(-6 * k, 1 * k);
    ctx.closePath();
    ctx.fill();
    return;
  }
  if (shape === 'stripes') {
    // Two 45 deg stripes 14 x 2 with a 4 px gap. Small hazard: one stripe, no gap.
    ctx.save();
    ctx.rotate(-Math.PI / 4);
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'butt';
    const half = 7 * k;
    ctx.beginPath();
    if (mark.small) {
      ctx.moveTo(-half, 0);
      ctx.lineTo(half, 0);
    } else {
      const gap = 4 * k;
      const sep = (strokeWidth + gap) / 2;
      ctx.moveTo(-half, -sep);
      ctx.lineTo(half, -sep);
      ctx.moveTo(-half, sep);
      ctx.lineTo(half, sep);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  // Cross (X): 12 x 2 arms. Small hazards keep the plain X, no detail lines.
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'butt';
  const arm = (12 * k) / 2 / Math.SQRT2;
  ctx.beginPath();
  ctx.moveTo(-arm, -arm);
  ctx.lineTo(arm, arm);
  ctx.moveTo(-arm, arm);
  ctx.lineTo(arm, -arm);
  ctx.stroke();
}
