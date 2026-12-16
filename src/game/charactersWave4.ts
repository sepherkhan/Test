/**
 * CRATE WAVE 4 code-drawn character art (PICKLEBALL, GARDEN, WEATHER, TOYBOX, SCHOOL).
 *
 * Every form is layered Canvas 2D: flat crate colours, ink outline, two dot
 * eyes and calm tile loops. Run effects stay behind the body, fade slowly and
 * use source-over alpha only. No shadowBlur, no flashing, no images. Reduce
 * Motion draws a clean still tile and drops the run effects.
 */

import { drawPickleballCharacter, drawPickleballSecretReveal } from './charactersPickleballWave4';

type PathFn = (ctx: CanvasRenderingContext2D) => void;
type Palette = readonly string[];

const TAU = Math.PI * 2;
const WHITE = '#ffffff';
const deg = (d: number): number => (d * Math.PI) / 180;

export type Wave4Category =
  | 'garden'
  | 'weather'
  | 'toybox'
  | 'school'
  | 'camping'
  | 'cinema'
  | 'ninja'
  | 'clinic'
  | 'detective';

export const WAVE4_CATEGORIES: readonly Wave4Category[] = [
  'garden',
  'weather',
  'toybox',
  'school',
  'camping',
  'cinema',
  'ninja',
  'clinic',
  'detective',
];

export const WAVE4_CRATE_IDS = [
  'pickleball',
  'garden',
  'weather',
  'toybox',
  'school',
  'camping',
  'cinema',
  'ninja',
  'clinic',
  'detective',
] as const;

export const WAVE4_SEAL_SKIN_IDS: readonly string[] = [
  'garden_gnome',
  'weather_thunder',
  'toybox_king',
  'school_honor',
  'camping_ranger',
  'cinema_oscar',
  'ninja_master',
  'clinic_doctor',
  'detective_sleuth',
];

export const WAVE4_SECRET_SKIN_IDS: readonly string[] = ['pickleball_dinklegend'];

export interface Wave4DrawOptions {
  /** Run time in seconds. Defined during play; undefined on tiles and icons. */
  runTime?: number;
  /** Paddle lift in pixels for the Dink Legend reveal only (0 in play and tiles). */
  paddleLift?: number;
}

export function isWave4Category(category: string): category is Wave4Category {
  return (WAVE4_CATEGORIES as readonly string[]).includes(category);
}

export function isWave4SecretSkinId(skinId: string): boolean {
  return skinId === 'pickleball_dinklegend' || WAVE4_SEAL_SKIN_IDS.includes(skinId);
}

function stroke(ctx: CanvasRenderingContext2D, r: number, color: string, width = 1): void {
  ctx.lineWidth = Math.max(1.3, r * 0.072 * width);
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function fillShape(ctx: CanvasRenderingContext2D, r: number, path: PathFn, fill: string, outline: string, width = 1): void {
  ctx.beginPath();
  path(ctx);
  ctx.fillStyle = fill;
  ctx.fill();
  stroke(ctx, r, outline, width);
}

function line(ctx: CanvasRenderingContext2D, r: number, path: PathFn, color: string, width = 1): void {
  ctx.beginPath();
  path(ctx);
  stroke(ctx, r, color, width);
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number): void {
  ctx.moveTo(x + rad, y);
  ctx.arc(x, y, Math.max(0.01, rad), 0, TAU);
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number): void {
  const k = Math.min(rad, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.moveTo(x + k, y);
  ctx.lineTo(x + w - k, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + k);
  ctx.lineTo(x + w, y + h - k);
  ctx.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  ctx.lineTo(x + k, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - k);
  ctx.lineTo(x, y + k);
  ctx.quadraticCurveTo(x, y, x + k, y);
  ctx.closePath();
}

function poly(ctx: CanvasRenderingContext2D, pts: readonly (readonly [number, number])[]): void {
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number, points: number, rot = 0): void {
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / points - Math.PI / 2;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, a = 1): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(0.2, a));
  ctx.translate(x, y);
  ctx.beginPath();
  star(ctx, 0, 0, size, size * 0.34, 4);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, color: string, a = 1): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(0.2, a));
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.01, rad), 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function eyes(ctx: CanvasRenderingContext2D, r: number, x1: number, x2: number, y: number, size: number, color: string, blink = false): void {
  const rad = Math.max(size, r * (r <= 14 ? 0.1 : 0.062));
  for (const x of [x1, x2]) {
    if (blink) {
      ctx.beginPath();
      rrect(ctx, x - rad * 0.9, y - rad * 0.2, rad * 1.8, rad * 0.4, rad * 0.2);
      ctx.fillStyle = color;
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * 1.08, 0, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    if (r > 15) {
      ctx.beginPath();
      ctx.arc(x - rad * 0.3, y - rad * 0.34, Math.max(0.7, rad * 0.3), 0, TAU);
      ctx.fillStyle = WHITE;
      ctx.fill();
    }
  }
}

function osc(t: number, period: number, phase = 0): number {
  return Math.sin((t / period) * TAU + phase);
}

type BodyShape =
  | 'round'
  | 'wide'
  | 'tall'
  | 'square'
  | 'pear'
  | 'drop'
  | 'cloud'
  | 'star'
  | 'kite'
  | 'bell'
  | 'flask'
  | 'book'
  | 'cone'
  | 'globe';

function bodyPath(ctx: CanvasRenderingContext2D, shape: BodyShape, r: number): void {
  switch (shape) {
    case 'wide':
      ellipse(ctx, 0, r * 0.08, r * 0.64, r * 0.46);
      return;
    case 'tall':
      rrect(ctx, -r * 0.36, -r * 0.5, r * 0.72, r * 1.02, r * 0.28);
      return;
    case 'square':
      rrect(ctx, -r * 0.48, -r * 0.42, r * 0.96, r * 0.9, r * 0.16);
      return;
    case 'pear':
      ctx.moveTo(0, -r * 0.56);
      ctx.bezierCurveTo(r * 0.44, -r * 0.5, r * 0.64, r * 0.1, r * 0.5, r * 0.44);
      ctx.quadraticCurveTo(r * 0.36, r * 0.64, 0, r * 0.62);
      ctx.quadraticCurveTo(-r * 0.36, r * 0.64, -r * 0.5, r * 0.44);
      ctx.bezierCurveTo(-r * 0.64, r * 0.1, -r * 0.44, -r * 0.5, 0, -r * 0.56);
      ctx.closePath();
      return;
    case 'drop':
      ctx.moveTo(0, -r * 0.66);
      ctx.bezierCurveTo(r * 0.28, -r * 0.3, r * 0.56, r * 0.02, r * 0.5, r * 0.3);
      ctx.quadraticCurveTo(r * 0.36, r * 0.64, 0, r * 0.64);
      ctx.quadraticCurveTo(-r * 0.36, r * 0.64, -r * 0.5, r * 0.3);
      ctx.bezierCurveTo(-r * 0.56, r * 0.02, -r * 0.28, -r * 0.3, 0, -r * 0.66);
      ctx.closePath();
      return;
    case 'cloud':
      ctx.moveTo(-r * 0.58, r * 0.2);
      ctx.bezierCurveTo(-r * 0.72, -r * 0.08, -r * 0.44, -r * 0.32, -r * 0.22, -r * 0.24);
      ctx.bezierCurveTo(-r * 0.12, -r * 0.58, r * 0.32, -r * 0.58, r * 0.38, -r * 0.24);
      ctx.bezierCurveTo(r * 0.66, -r * 0.24, r * 0.72, r * 0.12, r * 0.46, r * 0.28);
      ctx.quadraticCurveTo(r * 0.2, r * 0.42, -r * 0.08, r * 0.34);
      ctx.quadraticCurveTo(-r * 0.42, r * 0.4, -r * 0.58, r * 0.2);
      ctx.closePath();
      return;
    case 'star':
      star(ctx, 0, 0, r * 0.66, r * 0.36, 6, 0);
      return;
    case 'kite':
      poly(ctx, [[0, -r * 0.66], [r * 0.48, 0], [0, r * 0.66], [-r * 0.48, 0]]);
      return;
    case 'bell':
      ctx.moveTo(0, -r * 0.62);
      ctx.bezierCurveTo(r * 0.4, -r * 0.56, r * 0.5, -r * 0.06, r * 0.54, r * 0.34);
      ctx.lineTo(r * 0.62, r * 0.46);
      ctx.lineTo(-r * 0.62, r * 0.46);
      ctx.lineTo(-r * 0.54, r * 0.34);
      ctx.bezierCurveTo(-r * 0.5, -r * 0.06, -r * 0.4, -r * 0.56, 0, -r * 0.62);
      ctx.closePath();
      return;
    case 'flask':
      ctx.moveTo(-r * 0.18, -r * 0.6);
      ctx.lineTo(r * 0.18, -r * 0.6);
      ctx.lineTo(r * 0.2, -r * 0.16);
      ctx.lineTo(r * 0.58, r * 0.44);
      ctx.quadraticCurveTo(r * 0.5, r * 0.62, r * 0.22, r * 0.62);
      ctx.lineTo(-r * 0.22, r * 0.62);
      ctx.quadraticCurveTo(-r * 0.5, r * 0.62, -r * 0.58, r * 0.44);
      ctx.lineTo(-r * 0.2, -r * 0.16);
      ctx.closePath();
      return;
    case 'book':
      ctx.moveTo(-r * 0.66, -r * 0.34);
      ctx.quadraticCurveTo(-r * 0.32, -r * 0.46, 0, -r * 0.28);
      ctx.quadraticCurveTo(r * 0.32, -r * 0.46, r * 0.66, -r * 0.34);
      ctx.lineTo(r * 0.66, r * 0.42);
      ctx.quadraticCurveTo(r * 0.32, r * 0.3, 0, r * 0.48);
      ctx.quadraticCurveTo(-r * 0.32, r * 0.3, -r * 0.66, r * 0.42);
      ctx.closePath();
      return;
    case 'cone':
      poly(ctx, [[0, -r * 0.62], [r * 0.52, r * 0.48], [-r * 0.52, r * 0.48]]);
      return;
    case 'globe':
      circle(ctx, 0, r * 0.02, r * 0.58);
      return;
    case 'round':
    default:
      circle(ctx, 0, r * 0.06, r * 0.56);
      return;
  }
}

interface CritterOptions {
  shape: BodyShape;
  body?: string;
  belly?: string | false;
  faceY?: number;
  feet?: boolean;
  anim?: 'bob' | 'sway' | 'bounce' | 'float' | 'spin';
  seal?: boolean;
  eyeColor?: string;
  cheekColor?: string;
}

function drawCritter(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  ink: string,
  r: number,
  time: number,
  reduced: boolean,
  phase: number,
  opts: CritterOptions,
): void {
  const main = opts.body ?? p[0];
  const light = p[2];
  const accent = opts.cheekColor ?? p[3];
  const wave = reduced ? 0 : osc(time, 2.6, phase);
  const bob = opts.anim === 'bounce' ? Math.abs(wave) * r * 0.07 : opts.anim === 'float' ? wave * r * 0.05 : wave * r * 0.035;
  const sway = opts.anim === 'sway' ? wave * 0.075 : opts.anim === 'spin' ? wave * 0.11 : 0;

  if (opts.seal) {
    const spin = reduced ? 0.35 : time * 0.55;
    dot(ctx, 0, 0, r * 1.16, p[3], 0.16);
    ctx.save();
    ctx.rotate(spin * 0.3);
    line(ctx, r, (c) => ellipse(c, 0, 0, r * 1.02, r * 0.82), p[3], 1.2);
    line(ctx, r, (c) => {
      c.setLineDash([r * 0.24, r * 0.2]);
      ellipse(c, 0, 0, r * 0.86, r * 0.68);
    }, p[2], 0.9);
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(0, bob);
  if (sway) ctx.rotate(sway);

  if (opts.feet !== false) {
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.27, r * 0.62, r * 0.19, r * 0.11), p[1], ink, 0.9);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.27, r * 0.62, r * 0.19, r * 0.11), p[1], ink, 0.9);
  }

  fillShape(ctx, r, (c) => bodyPath(c, opts.shape, r), main, ink, 1.1);

  if (opts.belly !== false) {
    const belly = opts.belly ?? light;
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.22, r * 0.3, r * 0.19), belly, ink, 0.45);
  }

  const blink = !reduced && time % 4.2 < 0.13;
  const faceY = opts.faceY ?? -r * 0.06;
  const eyeColor = opts.eyeColor ?? ink;
  eyes(ctx, r, -r * 0.17, r * 0.17, faceY, r * 0.065, eyeColor, blink);
  dot(ctx, -r * 0.33, faceY + r * 0.16, r * 0.075, accent, 0.18);
  dot(ctx, r * 0.33, faceY + r * 0.16, r * 0.075, accent, 0.18);
  line(ctx, r, (c) => {
    c.moveTo(-r * 0.1, faceY + r * 0.19);
    c.quadraticCurveTo(0, faceY + r * 0.28, r * 0.1, faceY + r * 0.19);
  }, ink, 0.75);

  ctx.restore();

  if (opts.seal) {
    for (let i = 0; i < 3; i++) {
      const a = phase + i * (TAU / 3) + (reduced ? 0.2 : time * 0.4);
      sparkle(ctx, Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.72, r * 0.09, p[2], 0.18);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Shared decorations                                                  */
/* ------------------------------------------------------------------ */

function leaf(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, len: number, rot: number, fill: string, ink: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  fillShape(ctx, r, (c) => {
    c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.5, -len * 0.42, len, 0);
    c.quadraticCurveTo(len * 0.5, len * 0.42, 0, 0);
    c.closePath();
  }, fill, ink, 0.85);
  line(ctx, r, (c) => {
    c.moveTo(len * 0.12, 0);
    c.lineTo(len * 0.84, 0);
  }, ink, 0.55);
  ctx.restore();
}

function petalRing(ctx: CanvasRenderingContext2D, r: number, p: Palette, ink: string, count: number, dist: number, size: number, rot: number): void {
  for (let i = 0; i < count; i++) {
    const a = rot + (i / count) * TAU;
    ctx.save();
    ctx.translate(Math.cos(a) * dist, Math.sin(a) * dist);
    ctx.rotate(a + Math.PI / 2);
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, size * 0.55, size), i % 2 === 0 ? p[0] : p[1], ink, 0.8);
    if (i % 2 === 0) fillShape(ctx, r, (c) => ellipse(c, 0, -size * 0.18, size * 0.24, size * 0.46), p[1], ink, 0.4);
    ctx.restore();
  }
}

function wings(ctx: CanvasRenderingContext2D, r: number, ink: string, flap: number, color: string): void {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.34, -r * 0.2);
    ctx.rotate(side * (0.32 + flap));
    fillShape(ctx, r, (c) => ellipse(c, side * r * 0.26, 0, r * 0.34, r * 0.2), color, ink, 0.8);
    ctx.restore();
  }
}

function crown(ctx: CanvasRenderingContext2D, r: number, fill: string, ink: string, y = -r * 0.52): void {
  fillShape(ctx, r, (c) => {
    c.moveTo(-r * 0.28, y);
    c.lineTo(-r * 0.34, y - r * 0.24);
    c.lineTo(-r * 0.13, y - r * 0.12);
    c.lineTo(0, y - r * 0.32);
    c.lineTo(r * 0.13, y - r * 0.12);
    c.lineTo(r * 0.34, y - r * 0.24);
    c.lineTo(r * 0.28, y);
    c.closePath();
  }, fill, ink, 0.9);
  dot(ctx, 0, y - r * 0.09, r * 0.075, WHITE, 0.18);
}

function boltShape(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, scale: number): void {
  ctx.moveTo(x + r * 0.06 * scale, y - r * 0.26 * scale);
  ctx.lineTo(x - r * 0.12 * scale, y + r * 0.02 * scale);
  ctx.lineTo(x + r * 0.02 * scale, y + r * 0.02 * scale);
  ctx.lineTo(x - r * 0.07 * scale, y + r * 0.3 * scale);
  ctx.lineTo(x + r * 0.18 * scale, y - r * 0.06 * scale);
  ctx.lineTo(x + r * 0.03 * scale, y - r * 0.06 * scale);
  ctx.closePath();
}

function spoutPath(ctx: CanvasRenderingContext2D, r: number): void {
  poly(ctx, [[r * 0.36, -r * 0.1], [r * 0.74, -r * 0.34], [r * 0.82, -r * 0.2], [r * 0.44, r * 0.08]]);
}

function wheel(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, p: Palette, ink: string): void {
  fillShape(ctx, r, (c) => circle(c, x, y, r * 0.18), p[3], ink, 0.9);
  fillShape(ctx, r, (c) => circle(c, x, y, r * 0.075), p[1], ink, 0.55);
}

/* ------------------------------------------------------------------ */
/* GARDEN                                                              */
/* ------------------------------------------------------------------ */

function drawGarden(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const wave = reduced ? 0 : osc(t, 2.6, phase);
  switch (form) {
    case 'sprout': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'bob' });
      line(ctx, r, (c) => { c.moveTo(0, -r * 0.44); c.lineTo(0, -r * 0.68); }, ink, 1.2);
      leaf(ctx, r, 0, -r * 0.62, r * 0.38, -0.55, p[0], ink);
      leaf(ctx, r, 0, -r * 0.62, r * 0.38, 0.55 + Math.PI, p[0], ink);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.66, r * 0.08), p[3], ink, 0.65);
      return;
    }
    case 'ladybug': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'sway', belly: p[1] });
      fillShape(ctx, r, (c) => circle(c, -r * 0.32, r * 0.1, r * 0.12), p[3], ink, 0.7);
      fillShape(ctx, r, (c) => circle(c, r * 0.32, r * 0.1, r * 0.12), p[3], ink, 0.7);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.36, r * 0.1), p[3], ink, 0.7);
      line(ctx, r, (c) => {
        c.moveTo(0, -r * 0.44);
        c.lineTo(0, r * 0.44);
        c.moveTo(-r * 0.2, -r * 0.28);
        c.lineTo(-r * 0.34, -r * 0.54);
        c.moveTo(r * 0.2, -r * 0.28);
        c.lineTo(r * 0.34, -r * 0.54);
      }, ink, 0.95);
      fillShape(ctx, r, (c) => circle(c, -r * 0.34, -r * 0.56, r * 0.07), p[3], ink, 0.6);
      fillShape(ctx, r, (c) => circle(c, r * 0.34, -r * 0.54, r * 0.07), p[3], ink, 0.6);
      return;
    }
    case 'watercan': {
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.3, -r * 0.18);
        c.quadraticCurveTo(-r * 0.76, -r * 0.26, -r * 0.66, r * 0.06);
        c.quadraticCurveTo(-r * 0.58, r * 0.24, -r * 0.42, r * 0.12);
      }, p[1], ink, 0.95);
      fillShape(ctx, r, (c) => spoutPath(c, r), p[1], ink, 0.95);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'square', anim: 'bob', body: p[0] });
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.4, r * 0.27, r * 0.1), p[2], ink, 0.85);
      fillShape(ctx, r, (c) => circle(c, r * 0.86, r * 0.06 + wave * r * 0.04, r * 0.085), p[3], ink, 0.65);
      fillShape(ctx, r, (c) => circle(c, r * 0.7, r * 0.28 - wave * r * 0.03, r * 0.065), p[2], ink, 0.55);
      return;
    }
    case 'snail': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'pear', anim: 'sway', faceY: -r * 0.02 });
      fillShape(ctx, r, (c) => circle(c, r * 0.22, -r * 0.02, r * 0.38), p[3], ink, 1);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.22, -r * 0.34);
        c.quadraticCurveTo(r * 0.52, -r * 0.06, r * 0.18, r * 0.2);
        c.quadraticCurveTo(-r * 0.04, r * 0.22, r * 0.02, r * 0.02);
        c.quadraticCurveTo(r * 0.08, -r * 0.12, r * 0.24, -r * 0.08);
      }, ink, 0.85);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.2, -r * 0.42);
        c.lineTo(-r * 0.28, -r * 0.68);
        c.moveTo(-r * 0.02, -r * 0.44);
        c.lineTo(r * 0.02, -r * 0.7);
      }, ink, 0.9);
      fillShape(ctx, r, (c) => circle(c, -r * 0.28, -r * 0.7, r * 0.065), p[3], ink, 0.6);
      fillShape(ctx, r, (c) => circle(c, r * 0.02, -r * 0.72, r * 0.065), p[3], ink, 0.6);
      return;
    }
    case 'mushroom': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'tall', anim: 'bob', body: p[2], belly: false, feet: false, faceY: 0 });
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.62, -r * 0.18);
        c.quadraticCurveTo(-r * 0.58, -r * 0.68, 0, -r * 0.7);
        c.quadraticCurveTo(r * 0.58, -r * 0.68, r * 0.62, -r * 0.18);
        c.quadraticCurveTo(0, -r * 0.04, -r * 0.62, -r * 0.18);
        c.closePath();
      }, p[0], ink, 1.05);
      fillShape(ctx, r, (c) => circle(c, -r * 0.28, -r * 0.42, r * 0.09), p[2], ink, 0.45);
      fillShape(ctx, r, (c) => circle(c, r * 0.2, -r * 0.5, r * 0.075), p[2], ink, 0.45);
      fillShape(ctx, r, (c) => circle(c, r * 0.34, -r * 0.28, r * 0.055), p[2], ink, 0.45);
      return;
    }
    case 'bee': {
      const flap = reduced ? 0 : osc(t, 1.8, phase) * deg(10);
      wings(ctx, r, ink, flap, p[2]);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'wide', anim: 'float', body: p[0], belly: false });
      for (const x of [-r * 0.22, r * 0.08]) {
        fillShape(ctx, r, (c) => rrect(c, x, -r * 0.32, r * 0.13, r * 0.68, r * 0.07), p[3], ink, 0.55);
      }
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.18, -r * 0.44);
        c.quadraticCurveTo(-r * 0.24, -r * 0.64, -r * 0.34, -r * 0.68);
        c.moveTo(r * 0.18, -r * 0.44);
        c.quadraticCurveTo(r * 0.24, -r * 0.64, r * 0.34, -r * 0.68);
      }, ink, 0.9);
      fillShape(ctx, r, (c) => circle(c, -r * 0.34, -r * 0.68, r * 0.06), p[3], ink, 0.55);
      fillShape(ctx, r, (c) => circle(c, r * 0.34, -r * 0.68, r * 0.06), p[3], ink, 0.55);
      return;
    }
    case 'trowel': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'tall', anim: 'sway', body: p[0], belly: p[2], feet: false, faceY: -r * 0.02 });
      fillShape(ctx, r, (c) => rrect(c, -r * 0.16, -r * 0.7, r * 0.32, r * 0.26, r * 0.12), p[1], ink, 0.95);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.66, r * 0.055), p[2], ink, 0.6);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.34, r * 0.44, r * 0.28, r * 0.12, -0.4), p[1], ink, 0.75);
      leaf(ctx, r, r * 0.16, r * 0.36, r * 0.32, -0.5, p[3], ink);
      dot(ctx, -r * 0.3, r * 0.5, r * 0.08, p[3], 0.18);
      return;
    }
    case 'rose': {
      petalRing(ctx, r, p, ink, 6, r * 0.54, r * 0.26, -Math.PI / 2 + (reduced ? 0 : wave * 0.06));
      leaf(ctx, r, -r * 0.44, r * 0.38, r * 0.34, 2.5, p[3], ink);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'sway', body: p[0], belly: p[2] });
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.42, r * 0.11), p[2], ink, 0.7);
      fillShape(ctx, r, (c) => circle(c, -r * 0.32, r * 0.36, r * 0.08), p[3], ink, 0.55);
      return;
    }
    case 'sunflower': {
      petalRing(ctx, r, p, ink, 8, r * 0.56, r * 0.25, -Math.PI / 2 + (reduced ? 0 : wave * 0.05));
      line(ctx, r, (c) => {
        c.moveTo(0, r * 0.5);
        c.quadraticCurveTo(r * 0.08, r * 0.72, -r * 0.04, r * 0.82);
      }, p[3], 2.2);
      leaf(ctx, r, r * 0.02, r * 0.64, r * 0.34, 0.35, p[3], ink);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'sway', body: p[1], belly: p[0], feet: false });
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + 0.4;
        fillShape(ctx, r, (c) => circle(c, Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.28 + r * 0.06, r * 0.045), p[2], p[1], 0.35);
      }
      return;
    }
    default: {
      // Garden Keeper: the Epic seal gnome.
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'pear', anim: 'bob', body: p[0], belly: p[1], seal: true, faceY: -r * 0.12 });
      // White beard under the face.
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.34, r * 0.06);
        c.quadraticCurveTo(-r * 0.3, r * 0.46, 0, r * 0.58);
        c.quadraticCurveTo(r * 0.3, r * 0.46, r * 0.34, r * 0.06);
        c.quadraticCurveTo(0, r * 0.22, -r * 0.34, r * 0.06);
        c.closePath();
      }, p[2], ink, 0.9);
      // Green hat with a folded brim.
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.44, -r * 0.3);
        c.quadraticCurveTo(-r * 0.18, -r * 0.66, r * 0.1, -r * 0.86);
        c.quadraticCurveTo(r * 0.26, -r * 0.56, r * 0.44, -r * 0.3);
        c.quadraticCurveTo(0, -r * 0.44, -r * 0.44, -r * 0.3);
        c.closePath();
      }, p[0], ink, 1);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.32, r * 0.46, r * 0.1), p[1], ink, 0.8);
      fillShape(ctx, r, (c) => circle(c, r * 0.2, -r * 0.42, r * 0.09), p[3], ink, 0.65);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.28, r * 0.11), p[3], ink, 0.7);
      dot(ctx, r * 0.02, r * 0.24, r * 0.06, WHITE, 0.18);
      return;
    }
  }
}

/* ------------------------------------------------------------------ */
/* WEATHER                                                             */
/* ------------------------------------------------------------------ */

function drawWeather(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const wave = reduced ? 0 : osc(t, 2.6, phase);
  switch (form) {
    case 'sun': {
      const rot = reduced ? 0 : t * 0.12;
      for (let i = 0; i < 8; i++) {
        const a = rot + (i / 8) * TAU;
        line(ctx, r, (c) => {
          c.moveTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
          c.lineTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86);
        }, i % 2 === 0 ? p[0] : p[3], 2.1);
      }
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'bob', belly: p[2], cheekColor: p[3] });
      return;
    }
    case 'cloud': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'cloud', anim: 'float', body: p[0], belly: p[2], feet: false, faceY: 0 });
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.18, -r * 0.34, r * 0.18, r * 0.12, -0.3), p[2], ink, 0.55);
      fillShape(ctx, r, (c) => circle(c, r * 0.32, r * 0.42, r * 0.07), p[3], ink, 0.55);
      fillShape(ctx, r, (c) => circle(c, -r * 0.26, r * 0.45, r * 0.06), p[3], ink, 0.55);
      return;
    }
    case 'raindrop': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'drop', anim: 'bob', body: p[0], belly: p[2], feet: false, faceY: 0 });
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.18, -r * 0.2, r * 0.08, r * 0.13, -0.4), p[2], ink, 0.5);
      fillShape(ctx, r, (c) => circle(c, -r * 0.56, r * 0.2 + wave * r * 0.05, r * 0.07), p[3], ink, 0.55);
      fillShape(ctx, r, (c) => circle(c, r * 0.56, r * 0.32 - wave * r * 0.05, r * 0.06), p[3], ink, 0.55);
      return;
    }
    case 'snowflake': {
      const spin = reduced ? 0 : osc(t, 3.4, phase) * deg(8);
      ctx.save();
      ctx.rotate(spin);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        line(ctx, r, (c) => {
          c.moveTo(0, 0);
          c.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
        }, p[0], 1.8);
        for (const s of [-1, 1]) {
          line(ctx, r, (c) => {
            c.moveTo(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52);
            c.lineTo(Math.cos(a + s * 0.5) * r * 0.68, Math.sin(a + s * 0.5) * r * 0.68);
          }, p[2], 1.1);
        }
      }
      ctx.restore();
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'float', body: p[2], belly: p[0], feet: false, eyeColor: ink });
      dot(ctx, -r * 0.58, -r * 0.36, r * 0.07, p[3], 0.18);
      dot(ctx, r * 0.56, r * 0.42, r * 0.06, p[3], 0.18);
      return;
    }
    case 'wind': {
      for (let i = 0; i < 2; i++) {
        const off = reduced ? 0 : osc(t, 2.8, phase + i * 1.1) * r * 0.05;
        line(ctx, r, (c) => {
          c.moveTo(-r * 0.64, r * (0.16 + i * 0.26) + off);
          c.quadraticCurveTo(-r * 0.2, r * (0.04 + i * 0.26) + off, r * 0.34, r * (0.18 + i * 0.26) + off);
          c.quadraticCurveTo(r * 0.64, r * (0.28 + i * 0.26) + off, r * 0.56, r * (0.08 + i * 0.26) + off);
        }, i === 0 ? p[2] : p[3], 1.5);
      }
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'sway', body: p[0], belly: p[2], feet: false });
      leaf(ctx, r, r * 0.26, -r * 0.54, r * 0.28, 0.6 + wave * 0.08, p[3], ink);
      return;
    }
    case 'rainbow': {
      const arcs = [p[0], p[1], p[2], p[3]];
      for (let i = arcs.length - 1; i >= 0; i--) {
        line(ctx, r, (c) => {
          c.arc(0, r * 0.34, r * (0.76 - i * 0.11), Math.PI, TAU);
        }, ink, 2.2);
        line(ctx, r, (c) => {
          c.arc(0, r * 0.34, r * (0.76 - i * 0.11), Math.PI, TAU);
        }, arcs[i], 1.7);
      }
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'cloud', anim: 'float', body: p[2], belly: p[0], feet: false, faceY: 0.04 });
      fillShape(ctx, r, (c) => circle(c, -r * 0.5, r * 0.3, r * 0.14), p[2], ink, 0.8);
      fillShape(ctx, r, (c) => circle(c, r * 0.5, r * 0.3, r * 0.14), p[2], ink, 0.8);
      dot(ctx, -r * 0.46, -r * 0.32, r * 0.055, p[1], 0.18);
      dot(ctx, r * 0.46, -r * 0.32, r * 0.055, p[0], 0.18);
      return;
    }
    case 'fog': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'wide', anim: 'float', body: p[0], belly: p[2], feet: false, faceY: 0 });
      for (let i = 0; i < 2; i++) {
        const off = reduced ? 0 : osc(t, 3.2, phase + i * 1.4) * r * 0.06;
        fillShape(ctx, r, (c) => ellipse(c, (i === 0 ? -1 : 1) * r * 0.34 + off, r * (0.3 + i * 0.12), r * 0.28, r * 0.11), i === 0 ? p[2] : p[3], ink, 0.55);
      }
      dot(ctx, -r * 0.44, -r * 0.32, r * 0.08, p[3], 0.18);
      return;
    }
    case 'stormcloud': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'cloud', anim: 'bob', body: p[0], belly: p[1], feet: false, faceY: 0 });
      fillShape(ctx, r, (c) => boltShape(c, r, r * 0.32, r * 0.38, 0.9), p[3], ink, 0.85);
      fillShape(ctx, r, (c) => circle(c, -r * 0.34, r * 0.5, r * 0.065), p[2], ink, 0.55);
      fillShape(ctx, r, (c) => circle(c, -r * 0.08, r * 0.54, r * 0.055), p[2], ink, 0.55);
      dot(ctx, 0, -r * 0.2, r * 0.42, p[2], 0.12);
      return;
    }
    case 'sunset': {
      const glow = reduced ? 0.14 : 0.18 + 0.04 * osc(t, 3.0, phase);
      dot(ctx, 0, 0, r * 0.92, p[3], glow);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'bob', body: p[0], belly: p[2], feet: false });
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.44, r * 0.22, r * 0.24, r * 0.09, -0.1), p[1], ink, 0.6);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.42, -r * 0.28, r * 0.22, r * 0.085, 0.12), p[1], ink, 0.6);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.3, r * 0.46, r * 0.2, r * 0.08, 0.05), p[2], ink, 0.5);
      dot(ctx, -r * 0.42, -r * 0.4, r * 0.06, p[3], 0.18);
      return;
    }
    default: {
      // Thunder King: the Epic seal storm.
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * r * 0.56, r * 0.14);
        ctx.rotate(side * 0.2);
        fillShape(ctx, r, (c) => boltShape(c, r, 0, 0, 1.1), p[3], ink, 0.95);
        ctx.restore();
      }
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'cloud', anim: 'float', body: p[0], belly: p[1], feet: false, seal: true, faceY: -r * 0.04 });
      crown(ctx, r, p[3], ink, -r * 0.38);
      fillShape(ctx, r, (c) => boltShape(c, r, 0, r * 0.34 + wave * r * 0.02, 0.82), p[3], ink, 0.9);
      fillShape(ctx, r, (c) => circle(c, -r * 0.4, r * 0.36, r * 0.06), p[2], ink, 0.5);
      fillShape(ctx, r, (c) => circle(c, r * 0.4, r * 0.34, r * 0.06), p[2], ink, 0.5);
      dot(ctx, 0, 0, r * 0.86, p[3], 0.12);
      return;
    }
  }
}

/* ------------------------------------------------------------------ */
/* TOYBOX                                                              */
/* ------------------------------------------------------------------ */

function drawToybox(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const wave = reduced ? 0 : osc(t, 2.6, phase);
  switch (form) {
    case 'block': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'square', anim: 'bob', body: p[0], belly: p[2], feet: false });
      fillShape(ctx, r, (c) => rrect(c, -r * 0.3, -r * 0.58, r * 0.2, r * 0.16, r * 0.04), p[2], ink, 0.75);
      fillShape(ctx, r, (c) => rrect(c, r * 0.1, -r * 0.58, r * 0.2, r * 0.16, r * 0.04), p[2], ink, 0.75);
      fillShape(ctx, r, (c) => {
        ctx.beginPath();
        star(c, 0, r * 0.3, r * 0.13, r * 0.055, 5, 0);
      }, p[3], ink, 0.65);
      return;
    }
    case 'ball': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'bounce', body: p[0], belly: p[2], feet: false });
      fillShape(ctx, r, (c) => {
        c.ellipse(0, 0, r * 0.54, r * 0.17, 0.3, 0, TAU);
      }, p[1], ink, 0.7);
      fillShape(ctx, r, (c) => {
        ctx.beginPath();
        star(c, -r * 0.24, -r * 0.26, r * 0.14, r * 0.06, 5, 0);
      }, p[3], ink, 0.65);
      dot(ctx, r * 0.28, r * 0.26, r * 0.12, p[2], 0.18);
      return;
    }
    case 'top': {
      ctx.save();
      ctx.rotate(reduced ? 0 : osc(t, 1.6, phase) * deg(6));
      fillShape(ctx, r, (c) => rrect(c, -r * 0.07, -r * 0.76, r * 0.14, r * 0.26, r * 0.06), p[2], ink, 0.85);
      fillShape(ctx, r, (c) => bodyPath(c, 'cone', r), p[0], ink, 1.1);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'spin', body: p[0], belly: p[1], feet: false, faceY: 0.02 });
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.18, r * 0.48, r * 0.1), p[1], ink, 0.75);
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.52, r * 0.58, r * 0.12), p[3], ink, 0.75);
      ctx.restore();
      return;
    }
    case 'kite': {
      ctx.save();
      ctx.rotate(reduced ? 0 : osc(t, 2.4, phase) * deg(5));
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'kite', anim: 'float', body: p[0], belly: p[2], feet: false, faceY: -r * 0.02 });
      line(ctx, r, (c) => {
        c.moveTo(0, -r * 0.62);
        c.lineTo(0, r * 0.6);
        c.moveTo(-r * 0.44, 0);
        c.lineTo(r * 0.44, 0);
      }, p[1], 1.15);
      line(ctx, r, (c) => {
        c.moveTo(0, r * 0.6);
        c.quadraticCurveTo(r * 0.3, r * 0.72, r * 0.08, r * 0.86);
      }, ink, 1.2);
      fillShape(ctx, r, (c) => poly(c, [[r * 0.04, r * 0.7], [r * 0.2, r * 0.78], [r * 0.04, r * 0.86], [-r * 0.1, r * 0.78]]), p[3], ink, 0.7);
      dot(ctx, 0, 0, r * 0.74, p[2], 0.14);
      ctx.restore();
      return;
    }
    case 'windup': {
      const turn = reduced ? 0 : osc(t, 2.2, phase) * 0.25;
      line(ctx, r, (c) => { c.moveTo(r * 0.42, 0); c.lineTo(r * 0.66, 0); }, p[3], 1.8);
      fillShape(ctx, r, (c) => circle(c, r * 0.7, 0, r * 0.16), p[3], ink, 0.85);
      line(ctx, r, (c) => {
        c.save();
        c.translate(r * 0.7, 0);
        c.rotate(turn);
        c.moveTo(-r * 0.14, 0);
        c.lineTo(r * 0.14, 0);
        c.moveTo(0, -r * 0.14);
        c.lineTo(0, r * 0.14);
        c.restore();
      }, ink, 0.9);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'square', anim: 'sway', body: p[0], belly: p[2], feet: false });
      fillShape(ctx, r, (c) => rrect(c, -r * 0.28, -r * 0.3, r * 0.56, r * 0.2, r * 0.08), p[1], ink, 0.75);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.32, r * 0.11), p[3], ink, 0.75);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.32, r * 0.04), p[1], ink, 0.4);
      line(ctx, r, (c) => { c.moveTo(0, -r * 0.44); c.lineTo(0, -r * 0.58); }, ink, 1.1);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.62, r * 0.07), p[3], ink, 0.6);
      return;
    }
    case 'train': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'square', anim: 'bob', body: p[0], belly: p[2], feet: false, faceY: -r * 0.02 });
      fillShape(ctx, r, (c) => rrect(c, -r * 0.36, -r * 0.58, r * 0.46, r * 0.36, r * 0.08), p[1], ink, 0.95);
      fillShape(ctx, r, (c) => rrect(c, r * 0.18, -r * 0.64, r * 0.16, r * 0.26, r * 0.05), p[2], ink, 0.9);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.26, -r * 0.7, r * 0.12, r * 0.09), p[2], ink, 0.75);
      wheel(ctx, r, -r * 0.28, r * 0.44, p, ink);
      wheel(ctx, r, r * 0.24, r * 0.44, p, ink);
      line(ctx, r, (c) => { c.moveTo(-r * 0.48, r * 0.54); c.lineTo(r * 0.46, r * 0.54); }, p[1], 1.3);
      dot(ctx, r * 0.36 - wave * r * 0.04, -r * 0.86, r * 0.13, p[2], 0.16);
      dot(ctx, r * 0.54 - wave * r * 0.04, -r * 0.8, r * 0.08, p[2], 0.16);
      return;
    }
    case 'drum': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'tall', anim: 'bounce', body: p[0], belly: p[1], feet: false, faceY: 0 });
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.44, r * 0.4, r * 0.15), p[2], ink, 0.95);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.44, r * 0.28, r * 0.09), p[1], ink, 0.5);
      for (const side of [-1, 1]) {
        const tilt = reduced ? 0 : wave * deg(8) * side;
        ctx.save();
        ctx.translate(side * r * 0.56, -r * 0.36);
        ctx.rotate(side * 0.55 + tilt);
        line(ctx, r, (c) => { c.moveTo(0, 0); c.lineTo(0, r * 0.44); }, ink, 2.1);
        fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.1), p[3], ink, 0.8);
        ctx.restore();
      }
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.32, -r * 0.14);
        c.lineTo(r * 0.32, -r * 0.14);
        c.moveTo(-r * 0.32, r * 0.1);
        c.lineTo(r * 0.32, r * 0.1);
      }, p[3], 0.85);
      return;
    }
    case 'teddy': {
      fillShape(ctx, r, (c) => circle(c, -r * 0.36, -r * 0.46, r * 0.17), p[1], ink, 0.95);
      fillShape(ctx, r, (c) => circle(c, r * 0.36, -r * 0.46, r * 0.17), p[1], ink, 0.95);
      fillShape(ctx, r, (c) => circle(c, -r * 0.36, -r * 0.46, r * 0.085), p[2], p[1], 0.4);
      fillShape(ctx, r, (c) => circle(c, r * 0.36, -r * 0.46, r * 0.085), p[2], p[1], 0.4);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'sway', body: p[0], belly: p[2], faceY: -r * 0.08 });
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.04, r * 0.17, r * 0.13), p[2], ink, 0.6);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.36, r * 0.06), p[3], ink, 0.65);
      return;
    }
    case 'plane': {
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.06, -r * 0.1], [-r * 0.66, -r * 0.44], [-r * 0.46, -r * 0.02]]), p[1], ink, 0.95);
      fillShape(ctx, r, (c) => poly(c, [[r * 0.06, -r * 0.1], [r * 0.66, -r * 0.44], [r * 0.46, -r * 0.02]]), p[1], ink, 0.95);
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.52, r * 0.26], [-r * 0.74, r * 0.48], [-r * 0.34, r * 0.42]]), p[3], ink, 0.9);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'wide', anim: 'float', body: p[0], belly: p[2], feet: false });
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.34, r * 0.3, r * 0.11), p[1], ink, 0.75);
      const prop = reduced ? 0 : osc(t, 0.7, phase) * 0.9;
      ctx.save();
      ctx.translate(r * 0.64, 0);
      ctx.rotate(prop);
      line(ctx, r, (c) => { c.moveTo(0, -r * 0.3); c.lineTo(0, r * 0.3); }, p[3], 1.8);
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.07), p[2], ink, 0.6);
      ctx.restore();
      dot(ctx, -r * 0.5, -r * 0.28, r * 0.11, p[2], 0.16);
      return;
    }
    default: {
      // Toybox King: the Epic seal toy monarch.
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.46, -r * 0.16);
        c.quadraticCurveTo(-r * 0.7, r * 0.26, -r * 0.46, r * 0.56);
        c.lineTo(r * 0.46, r * 0.56);
        c.quadraticCurveTo(r * 0.7, r * 0.26, r * 0.46, -r * 0.16);
        c.closePath();
      }, p[3], ink, 0.95);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'square', anim: 'bob', body: p[0], belly: p[2], feet: false, seal: true });
      crown(ctx, r, p[2], ink, -r * 0.4);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.46, r * 0.075), p[3], ink, 0.55);
      line(ctx, r, (c) => { c.moveTo(0, r * 0.3); c.lineTo(r * 0.34, r * 0.22); }, p[1], 1.3);
      fillShape(ctx, r, (c) => circle(c, r * 0.36, r * 0.2, r * 0.11), p[3], ink, 0.8);
      fillShape(ctx, r, (c) => {
        ctx.beginPath();
        star(c, 0, r * 0.3, r * 0.1, r * 0.045, 5, 0);
      }, p[3], ink, 0.55);
      return;
    }
  }
}

/* ------------------------------------------------------------------ */
/* SCHOOL                                                              */
/* ------------------------------------------------------------------ */

function drawSchool(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const wave = reduced ? 0 : osc(t, 2.6, phase);
  switch (form) {
    case 'book': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'book', anim: 'bob', body: p[0], belly: false, feet: false, faceY: -r * 0.02 });
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.64, -r * 0.32);
        c.quadraticCurveTo(-r * 0.32, -r * 0.44, -r * 0.02, -r * 0.26);
        c.lineTo(-r * 0.02, r * 0.42);
        c.quadraticCurveTo(-r * 0.32, r * 0.26, -r * 0.64, r * 0.38);
        c.closePath();
      }, p[2], ink, 0.65);
      line(ctx, r, (c) => { c.moveTo(0, -r * 0.26); c.lineTo(0, r * 0.44); }, ink, 1);
      fillShape(ctx, r, (c) => rrect(c, r * 0.36, -r * 0.42, r * 0.16, r * 0.54, r * 0.04), p[3], ink, 0.7);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.48, r * 0.12);
        c.lineTo(-r * 0.2, r * 0.1);
        c.moveTo(-r * 0.48, r * 0.26);
        c.lineTo(-r * 0.2, r * 0.24);
      }, p[1], 0.75);
      for (const side of [-1, 1]) {
        fillShape(ctx, r, (c) => ellipse(c, side * r * 0.5, r * 0.44, r * 0.16, r * 0.08, side * 0.2), p[1], ink, 0.7);
      }
      return;
    }
    case 'pencil': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'tall', anim: 'sway', body: p[0], belly: p[2], feet: false, faceY: 0 });
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.22, r * 0.52], [r * 0.22, r * 0.52], [0, r * 0.74]]), p[1], ink, 0.95);
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.64], [r * 0.08, r * 0.64], [0, r * 0.74]]), p[2], ink, 0.6);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.36, -r * 0.68, r * 0.72, r * 0.2, r * 0.07), p[3], ink, 0.95);
      line(ctx, r, (c) => { c.moveTo(-r * 0.34, -r * 0.56); c.lineTo(r * 0.34, -r * 0.56); }, ink, 0.65);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.36, -r * 0.5, r * 0.72, r * 0.1, r * 0.03), p[2], ink, 0.65);
      dot(ctx, r * 0.46, -r * 0.42, r * 0.06, p[2], 0.18);
      return;
    }
    case 'apple': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'round', anim: 'bob', body: p[0], belly: p[2] });
      line(ctx, r, (c) => {
        c.moveTo(0, -r * 0.44);
        c.quadraticCurveTo(r * 0.08, -r * 0.62, -r * 0.02, -r * 0.72);
      }, p[1], 1.7);
      leaf(ctx, r, r * 0.04, -r * 0.62, r * 0.34, -0.35 + wave * 0.06, p[3], ink);
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.2, -r * 0.2, r * 0.07, r * 0.12, -0.4), p[2], ink, 0.4);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.42, r * 0.07), p[3], ink, 0.55);
      return;
    }
    case 'bookbag': {
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.34, -r * 0.36);
        c.quadraticCurveTo(-r * 0.3, -r * 0.72, 0, -r * 0.72);
        c.quadraticCurveTo(r * 0.3, -r * 0.72, r * 0.34, -r * 0.36);
      }, p[3], ink, 1.3);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'square', anim: 'bob', body: p[0], belly: p[1], feet: false, faceY: -r * 0.08 });
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.44, -r * 0.28);
        c.quadraticCurveTo(0, -r * 0.06, r * 0.44, -r * 0.28);
        c.lineTo(r * 0.42, -r * 0.08);
        c.quadraticCurveTo(0, r * 0.12, -r * 0.42, -r * 0.08);
        c.closePath();
      }, p[1], ink, 0.8);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.28, r * 0.1, r * 0.56, r * 0.28, r * 0.09), p[2], ink, 0.8);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.07, r * 0.1, r * 0.14, r * 0.12, r * 0.03), p[3], ink, 0.65);
      for (const side of [-1, 1]) {
        fillShape(ctx, r, (c) => ellipse(c, side * r * 0.5, r * 0.28, r * 0.12, r * 0.22), p[3], ink, 0.75);
      }
      return;
    }
    case 'ruler': {
      ctx.save();
      ctx.rotate(reduced ? 0 : osc(t, 2.8, phase) * deg(4));
      fillShape(ctx, r, (c) => rrect(c, r * 0.22, -r * 0.58, r * 0.32, r * 1.02, r * 0.14), p[3], ink, 0.95);
      fillShape(ctx, r, (c) => poly(c, [[r * 0.22, r * 0.4], [r * 0.54, r * 0.4], [r * 0.38, r * 0.68]]), p[2], ink, 0.85);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'tall', anim: 'sway', body: p[0], belly: p[2], feet: false, faceY: -r * 0.02 });
      for (let i = 0; i < 5; i++) {
        const y = -r * 0.4 + i * r * 0.17;
        line(ctx, r, (c) => {
          c.moveTo(-r * 0.36, y);
          c.lineTo(i % 2 === 0 ? -r * 0.16 : -r * 0.24, y);
        }, p[1], 0.9);
      }
      dot(ctx, -r * 0.34, -r * 0.1, r * 0.6, p[2], 0.1);
      ctx.restore();
      return;
    }
    case 'globe': {
      const turn = reduced ? 0 : osc(t, 3.2, phase) * deg(5);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.08, r * 0.5, r * 0.16, r * 0.18, r * 0.04), p[1], ink, 0.9);
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.68, r * 0.34, r * 0.1), p[2], ink, 0.85);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'globe', anim: 'float', body: p[0], belly: p[2], feet: false, faceY: -r * 0.04 });
      ctx.save();
      ctx.rotate(turn);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.36, -r * 0.26);
        c.quadraticCurveTo(-r * 0.12, -r * 0.48, r * 0.06, -r * 0.24);
        c.quadraticCurveTo(r * 0.24, -r * 0.12, r * 0.06, r * 0.02);
        c.quadraticCurveTo(-r * 0.12, r * 0.02, -r * 0.2, -r * 0.08);
        c.quadraticCurveTo(-r * 0.32, -r * 0.08, -r * 0.36, -r * 0.26);
        c.closePath();
      }, p[3], ink, 0.6);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.24, r * 0.28, r * 0.16, r * 0.12, 0.3), p[3], ink, 0.6);
      ctx.restore();
      line(ctx, r, (c) => {
        c.arc(0, r * 0.02, r * 0.58, -0.5, 0.5);
        c.moveTo(r * 0.58, r * 0.02 - r * 0.28);
        c.quadraticCurveTo(r * 0.36, r * 0.02, r * 0.58, r * 0.02 + r * 0.28);
      }, ink, 0.6);
      return;
    }
    case 'brush': {
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'tall', anim: 'sway', body: p[0], belly: p[2], feet: false, faceY: 0 });
      fillShape(ctx, r, (c) => rrect(c, -r * 0.3, -r * 0.64, r * 0.6, r * 0.2, r * 0.07), p[2], ink, 0.95);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.34, -r * 0.64);
        c.quadraticCurveTo(-r * 0.42, -r * 0.9, -r * 0.18, -r * 0.92);
        c.quadraticCurveTo(r * 0.02, -r * 0.98, r * 0.2, -r * 0.92);
        c.quadraticCurveTo(r * 0.42, -r * 0.9, r * 0.34, -r * 0.64);
        c.closePath();
      }, p[1], ink, 0.95);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.16, -r * 0.88);
        c.lineTo(-r * 0.18, -r * 0.66);
        c.moveTo(r * 0.02, -r * 0.92);
        c.lineTo(0, -r * 0.66);
        c.moveTo(r * 0.18, -r * 0.88);
        c.lineTo(r * 0.18, -r * 0.66);
      }, p[2], 0.7);
      fillShape(ctx, r, (c) => circle(c, r * 0.54, -r * 0.46 + wave * r * 0.04, r * 0.12), p[3], ink, 0.75);
      fillShape(ctx, r, (c) => circle(c, -r * 0.52, -r * 0.3 - wave * r * 0.03, r * 0.07), p[3], ink, 0.65);
      return;
    }
    case 'science': {
      const rise = reduced ? 0 : osc(t, 2.4, phase) * r * 0.035;
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'flask', anim: 'bob', body: p[2], belly: p[0], feet: false, faceY: 0.04 });
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.44, r * 0.22);
        c.quadraticCurveTo(-r * 0.36, r * 0.56, 0, r * 0.56);
        c.quadraticCurveTo(r * 0.36, r * 0.56, r * 0.44, r * 0.22);
        c.quadraticCurveTo(0, r * 0.34, -r * 0.44, r * 0.22);
        c.closePath();
      }, p[1], ink, 0.7);
      for (const [x, y, rad] of [[-r * 0.24, r * 0.34, r * 0.075], [r * 0.18, r * 0.42, r * 0.06], [r * 0.1, -r * 0.54 - rise, r * 0.08]]) {
        fillShape(ctx, r, (c) => circle(c, x, y, rad), p[2], ink, 0.55);
        dot(ctx, x, y, rad * 1.45, p[2], 0.16);
      }
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.2, -r * 0.5);
        c.lineTo(r * 0.2, -r * 0.5);
      }, ink, 1.2);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.28, -r * 0.64, r * 0.56, r * 0.14, r * 0.06), p[3], ink, 0.85);
      return;
    }
    case 'bell': {
      ctx.save();
      ctx.rotate(reduced ? 0 : osc(t, 2.6, phase) * deg(4));
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.24, -r * 0.56);
        c.quadraticCurveTo(0, -r * 0.78, r * 0.24, -r * 0.56);
      }, p[1], 1.7);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'bell', anim: 'sway', body: p[0], belly: p[2], feet: false, faceY: -r * 0.06 });
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.44, r * 0.64, r * 0.1), p[1], ink, 0.85);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.58, r * 0.11), p[3], ink, 0.85);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.6, r * 0.09), p[2], ink, 0.7);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.32, r * 0.2);
        c.quadraticCurveTo(0, r * 0.08, r * 0.32, r * 0.2);
      }, p[3], 0.8);
      dot(ctx, -r * 0.46, -r * 0.34, r * 0.09, p[2], 0.18);
      ctx.restore();
      return;
    }
    default: {
      // Honor Student: the Epic seal scholar.
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.3, -r * 0.36);
        c.quadraticCurveTo(-r * 0.24, r * 0.4, r * 0.06, r * 0.54);
        c.quadraticCurveTo(r * 0.3, r * 0.38, r * 0.3, -r * 0.36);
        c.closePath();
      }, p[3], ink, 0.75);
      drawCritter(ctx, p, ink, r, t, reduced, phase, { shape: 'pear', anim: 'bob', body: p[0], belly: p[2], seal: true, faceY: -r * 0.06 });
      // Graduation cap.
      fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.8], [r * 0.56, -r * 0.56], [0, -r * 0.34], [-r * 0.56, -r * 0.56]]), p[1], ink, 1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.26, -r * 0.5, r * 0.52, r * 0.16, r * 0.05), p[0], ink, 0.8);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.36, -r * 0.68);
        c.quadraticCurveTo(r * 0.52, -r * 0.5, r * 0.44, -r * 0.26 + wave * r * 0.03);
      }, p[3], 1.5);
      fillShape(ctx, r, (c) => circle(c, r * 0.44, -r * 0.22, r * 0.075), p[3], ink, 0.65);
      // Medal and book pin.
      fillShape(ctx, r, (c) => {
        ctx.beginPath();
        star(c, -r * 0.22, r * 0.3, r * 0.13, r * 0.055, 5, 0);
      }, p[3], ink, 0.65);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.06, r * 0.26, r * 0.3, r * 0.18, r * 0.04), p[2], ink, 0.75);
      line(ctx, r, (c) => { c.moveTo(r * 0.09, r * 0.27); c.lineTo(r * 0.09, r * 0.43); }, p[1], 0.7);
      dot(ctx, 0, 0, r * 0.88, p[3], 0.12);
      return;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Run effects and public entry                                        */
/* ------------------------------------------------------------------ */

function runFade(runTime: number, duration: number, offset: number): { k: number; env: number } {
  const k = (((runTime / duration + offset) % 1) + 1) % 1;
  return { k, env: Math.sin(Math.PI * k) };
}

function drawRun(ctx: CanvasRenderingContext2D, category: Wave4Category, form: string, p: Palette, r: number, runTime: number): void {
  const seed = (form.charCodeAt(0) + category.length) % 5;
  for (let i = 0; i < 2; i++) {
    const { k, env } = runFade(runTime, 0.9 + seed * 0.04, i * 0.5 + 0.06);
    const x = -r * (0.2 + 0.46 * k);
    const y = r * (0.18 + i * 0.2 - 0.28 * k);
    dot(ctx, x, y, r * (0.07 + i * 0.015), i === 0 ? p[2] : p[3], env * 0.2);
  }
  const ring = runFade(runTime, 1.2, 0.08);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(0.18, ring.env * 0.18));
  ctx.beginPath();
  ctx.arc(0, 0, r * (0.42 + 0.5 * ring.k), 0, TAU);
  ctx.strokeStyle = p[3];
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.stroke();
  ctx.restore();
}

export function drawWave4Character(
  ctx: CanvasRenderingContext2D,
  category: Wave4Category | 'pickleball',
  form: string,
  p: Palette,
  ink: string,
  r: number,
  t: number,
  reduced: boolean,
  phase: number,
  options: Wave4DrawOptions = {},
): void {
  const time = reduced ? 0 : t;
  if (category === 'pickleball') {
    drawPickleballCharacter(ctx, category, form, p, ink, r, t, reduced, phase, options);
    return;
  }
  if (!reduced && typeof options.runTime === 'number') {
    drawRun(ctx, category, form, p, r, options.runTime);
  }
  if (category === 'garden' || category === 'camping') drawGarden(ctx, form, p, ink, r, time, reduced, phase);
  else if (category === 'weather' || category === 'clinic') drawWeather(ctx, form, p, ink, r, time, reduced, phase);
  else if (category === 'toybox' || category === 'cinema') drawToybox(ctx, form, p, ink, r, time, reduced, phase);
  else drawSchool(ctx, form, p, ink, r, time, reduced, phase);
}

/* ------------------------------------------------------------------ */
/* Seal reveal                                                        */
/* ------------------------------------------------------------------ */

const SEAL_ART: Readonly<Record<string, { category: Wave4Category; form: string; palette: readonly string[]; ink: string }>> = {
  garden_gnome: { category: 'garden', form: 'gnome', palette: ['#3CCB6E', '#1E7F48', '#F4FFF7', '#FFD24A'], ink: '#10301D' },
  weather_thunder: { category: 'weather', form: 'thunderking', palette: ['#B8F0FF', '#4A6FD9', '#F4FBFF', '#FFD24A'], ink: '#12284A' },
  toybox_king: { category: 'toybox', form: 'toyking', palette: ['#FFB13C', '#D96A1E', '#FFF3D6', '#6C8CFF'], ink: '#3A2008' },
  school_honor: { category: 'school', form: 'honor', palette: ['#6C8CFF', '#3A4FB8', '#F0F3FF', '#FFD24A'], ink: '#16204A' },
  camping_ranger: { category: 'garden', form: 'gnome', palette: ['#86C665', '#3E7C3A', '#F4FFF0', '#FFB45A'], ink: '#1B3518' },
  cinema_oscar: { category: 'toybox', form: 'toyking', palette: ['#FFD24A', '#D99A1E', '#FFF6D6', '#F26B9A'], ink: '#3A2608' },
  ninja_master: { category: 'school', form: 'honor', palette: ['#8B7CF6', '#3E32A8', '#F0EEFF', '#FFD24A'], ink: '#1B1647' },
  clinic_doctor: { category: 'weather', form: 'thunderking', palette: ['#39C7C2', '#1E8A88', '#F4FFFE', '#FFD24A'], ink: '#0E3331' },
  detective_sleuth: { category: 'school', form: 'honor', palette: ['#E2B34A', '#9A7420', '#FFF6D9', '#8B7CF6'], ink: '#3A2A08' },
};

export function drawWave4SecretReveal(
  ctx: CanvasRenderingContext2D,
  skinId: string,
  radius: number,
  elapsed: number,
  reducedMotion: boolean,
): void {
  if (skinId === 'pickleball_dinklegend') {
    drawPickleballSecretReveal(ctx, skinId, radius, elapsed, reducedMotion);
    return;
  }
  const art = SEAL_ART[skinId];
  if (!art) return;
  const p = art.palette;
  const t = reducedMotion ? 0 : elapsed;
  const grow = reducedMotion ? 1 : Math.min(1, Math.max(0, elapsed / 0.46));
  const eased = 1 - (1 - grow) * (1 - grow);
  const scale = 0.92 + 0.08 * eased;
  const phase = 0.8;

  // Static soft disc and halo rings. Motion is calm and slow.
  dot(ctx, 0, 0, radius * 1.6, p[3], 0.14);
  ctx.save();
  ctx.rotate(reducedMotion ? 0.4 : t * 0.42);
  line(ctx, radius, (c) => ellipse(c, 0, 0, radius * 1.42, radius * 1.18), p[3], 1.2);
  line(ctx, radius, (c) => {
    c.setLineDash([radius * 0.34, radius * 0.28]);
    ellipse(c, 0, 0, radius * 1.24, radius * 1.02);
  }, p[2], 1);
  ctx.setLineDash([]);
  ctx.restore();

  if (!reducedMotion) {
    for (let i = 0; i < 4; i++) {
      const a = phase + i * (TAU / 4) + t * 0.5;
      sparkle(ctx, Math.cos(a) * radius * 1.3, Math.sin(a) * radius * 0.95, radius * 0.13, p[2], 0.2);
    }
    const k = ((elapsed / 1.6) % 1 + 1) % 1;
    ctx.save();
    ctx.globalAlpha = Math.min(0.18, Math.sin(Math.PI * k) * 0.18);
    ctx.beginPath();
    ctx.arc(0, 0, radius * (0.9 + 0.6 * k), 0, TAU);
    ctx.strokeStyle = p[3];
    ctx.lineWidth = Math.max(1.2, radius * 0.05);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.scale(scale, scale);
  drawWave4Character(ctx, art.category, art.form, art.palette, art.ink, radius, t, reducedMotion, phase);
  ctx.restore();
}
