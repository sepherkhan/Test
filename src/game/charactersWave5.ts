/**
 * CRATE build wave 4 code-drawn character art:
 * CAMPING, CINEMA, NINJA, CLINIC and DETECTIVE.
 *
 * Every form is layered Canvas 2D: flat crate colours, ink outline, two eyes
 * and calm tile loops. Run effects stay behind the body, fade slowly and use
 * source-over alpha only. No shadowBlur, no flashing, no images. Reduce Motion
 * draws a clean still tile and drops the run effects.
 */

type PathFn = (ctx: CanvasRenderingContext2D) => void;
type Palette = readonly string[];

const TAU = Math.PI * 2;
const WHITE = '#ffffff';

export type Wave5Category = 'camping' | 'cinema' | 'ninja' | 'clinic' | 'detective';

export const WAVE5_CATEGORIES: readonly Wave5Category[] = ['camping', 'cinema', 'ninja', 'clinic', 'detective'];

export const WAVE5_CRATE_IDS = ['camping', 'cinema', 'ninja', 'clinic', 'detective'] as const;

export const WAVE5_SEAL_SKIN_IDS: readonly string[] = [
  'camping_bigfoot_pal',
  'cinema_screen_king',
  'ninja_grandmaster',
  'clinic_miracle_cure',
  'detective_mastermind',
];

export const WAVE5_SECRET_SKIN_IDS: readonly string[] = [];

export interface Wave5DrawOptions {
  /** Run time in seconds. Defined during play; undefined on tiles and icons. */
  runTime?: number;
}

export function isWave5Category(category: string): category is Wave5Category {
  return (WAVE5_CATEGORIES as readonly string[]).includes(category);
}

export function isWave5SecretSkinId(skinId: string): boolean {
  return WAVE5_SEAL_SKIN_IDS.includes(skinId);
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

/* ------------------------------------------------------------------ */
/* CAMPING                                                             */
/* ------------------------------------------------------------------ */

function drawCamping(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const time = reduced ? 0 : t;
  const sway = reduced ? 0 : osc(time, 2.8, phase) * 0.08;
  switch (form) {
    case 'tent': {
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.62, r * 0.48], [0, -r * 0.62], [r * 0.62, r * 0.48]]), p[1], ink, 1.1);
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.18, r * 0.48], [0, -r * 0.14], [r * 0.18, r * 0.48]]), p[3], ink, 0.75);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.46, r * 0.48);
        c.lineTo(-r * 0.46, r * 0.58);
        c.moveTo(r * 0.46, r * 0.48);
        c.lineTo(r * 0.46, r * 0.58);
      }, ink, 1);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.68, r * 0.075), p[2], ink, 0.6);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.12, r * 0.08, ink);
      break;
    }
    case 'campfire': {
      ctx.save();
      ctx.translate(0, r * 0.4);
      ctx.rotate(0.45 + sway * 0.2);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.48, -r * 0.09, r * 0.96, r * 0.18, r * 0.08), p[3], ink, 0.9);
      ctx.restore();
      ctx.save();
      ctx.translate(0, r * 0.4);
      ctx.rotate(-0.45 - sway * 0.2);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.48, -r * 0.09, r * 0.96, r * 0.18, r * 0.08), p[1], ink, 0.9);
      ctx.restore();
      fillShape(ctx, r, (c) => {
        c.moveTo(r * 0.02, -r * 0.6);
        c.bezierCurveTo(r * 0.46, -r * 0.2, r * 0.42, r * 0.3, 0, r * 0.32);
        c.bezierCurveTo(-r * 0.42, r * 0.3, -r * 0.46, -r * 0.2, r * 0.02, -r * 0.6);
      }, p[1], ink, 1);
      fillShape(ctx, r, (c) => {
        c.moveTo(0, -r * 0.28);
        c.quadraticCurveTo(r * 0.24, r * 0.02, 0, r * 0.24);
        c.quadraticCurveTo(-r * 0.24, r * 0.02, 0, -r * 0.28);
      }, p[0], ink, 0.55);
      eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.02, r * 0.075, ink);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.16, r * 0.045), p[2], ink, 0.4);
      break;
    }
    case 'mallow': {
      line(ctx, r, (c) => {
        c.moveTo(r * 0.1, r * 0.1);
        c.lineTo(r * 0.5, r * 0.62);
      }, p[3], 1.4);
      ctx.save();
      ctx.translate(0, 0);
      ctx.rotate(-0.14 + sway * 0.25);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 0.48, r * 0.68, r * 0.76, r * 0.16), p[2], ink, 1.1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.34, r * 0.06, r * 0.68, r * 0.22, r * 0.12), p[1], ink, 0.7);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.14, r * 0.075, ink);
      for (const [x, y, rad] of [[-0.2, 0.14, 0.055], [0.05, 0.2, 0.045], [0.22, 0.12, 0.04]]) {
        fillShape(ctx, r, (c) => circle(c, x * r, y * r, rad * r), p[1], ink, 0.4);
      }
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.2, -r * 0.34);
        c.quadraticCurveTo(-r * 0.06, -r * 0.4, r * 0.12, -r * 0.34);
      }, p[2], 0.7);
      ctx.restore();
      dot(ctx, -r * 0.36, -r * 0.26, r * 0.09, p[1], 0.16);
      break;
    }
    case 'lamp': {
      dot(ctx, 0, -r * 0.02, r * 0.62, p[0], 0.16);
      line(ctx, r, (c) => {
        c.arc(0, -r * 0.52, r * 0.28, Math.PI, TAU);
      }, p[3], 1.3);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.08, r * 0.38), p[0], ink, 1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.3, r * 0.26, r * 0.6, r * 0.16, r * 0.06), p[3], ink, 0.9);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.18, -r * 0.08);
        c.lineTo(r * 0.18, -r * 0.08);
      }, p[1], 0.7);
      eyes(ctx, r, -r * 0.11, r * 0.11, -r * 0.06, r * 0.07, ink);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.26, r * 0.06), p[2], ink, 0.45);
      break;
    }
    case 'compass': {
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.56), p[2], ink, 1.15);
      line(ctx, r, (c) => circle(c, 0, 0, r * 0.47), p[1], 1.4);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        line(ctx, r, (c) => {
          c.moveTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
          c.lineTo(Math.cos(a) * r * 0.44, Math.sin(a) * r * 0.44);
        }, p[3], 0.5);
      }
      ctx.save();
      ctx.rotate(-0.4 + sway + (reduced ? 0 : osc(time, 1.7, phase) * 0.4));
      fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.4], [r * 0.1, 0], [0, r * 0.08], [-r * 0.1, 0]]), p[1], ink, 0.7);
      fillShape(ctx, r, (c) => poly(c, [[0, r * 0.4], [r * 0.1, 0], [0, -r * 0.08], [-r * 0.1, 0]]), p[3], ink, 0.7);
      ctx.restore();
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.07), p[0], ink, 0.5);
      eyes(ctx, r, -r * 0.13, r * 0.13, r * 0.26, r * 0.065, ink);
      break;
    }
    case 'boot': {
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.22, -r * 0.46);
        c.lineTo(r * 0.16, -r * 0.46);
        c.quadraticCurveTo(r * 0.22, -r * 0.1, r * 0.32, r * 0.14);
        c.lineTo(r * 0.46, r * 0.22);
        c.quadraticCurveTo(r * 0.56, r * 0.28, r * 0.56, r * 0.44);
        c.lineTo(-r * 0.34, r * 0.44);
        c.lineTo(-r * 0.34, -r * 0.04);
        c.quadraticCurveTo(-r * 0.22, -r * 0.18, -r * 0.22, -r * 0.46);
        c.closePath();
      }, p[1], ink, 1.1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.38, r * 0.36, r * 0.98, r * 0.16, r * 0.07), p[3], ink, 0.85);
      for (let i = 0; i < 3; i++) {
        line(ctx, r, (c) => {
          c.moveTo(-r * 0.14, -r * 0.3 + i * r * 0.14);
          c.lineTo(r * 0.14, -r * 0.26 + i * r * 0.14);
        }, p[2], 0.7);
      }
      eyes(ctx, r, -r * 0.02, r * 0.2, r * 0.16, r * 0.065, ink);
      break;
    }
    case 'sleepbag': {
      ctx.save();
      ctx.rotate(sway * 0.3);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 0.32, r * 0.68, r * 0.86, r * 0.24), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.3, r * 0.4, r * 0.2), p[2], ink, 1);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.2, -r * 0.3);
        c.quadraticCurveTo(0, -r * 0.12, r * 0.2, -r * 0.3);
      }, p[3], 0.7);
      line(ctx, r, (c) => ellipse(c, 0, -r * 0.3, r * 0.26, r * 0.12), p[3], 0.6);
      eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.02, r * 0.068, ink, reduced ? false : osc(time, 3.2, phase) > 0.72);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.08, r * 0.14);
        c.quadraticCurveTo(0, r * 0.2, r * 0.08, r * 0.14);
      }, ink, 0.6);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.24, r * 0.34);
        c.lineTo(r * 0.24, r * 0.34);
      }, p[2], 0.7);
      ctx.restore();
      dot(ctx, r * 0.42, -r * 0.38, r * 0.075, p[2], 0.16);
      dot(ctx, r * 0.54, -r * 0.54, r * 0.06, p[2], 0.12);
      break;
    }
    case 'rangerhat': {
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.2, r * 0.6, r * 0.2), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.34, r * 0.14);
        c.quadraticCurveTo(-r * 0.3, -r * 0.4, 0, -r * 0.44);
        c.quadraticCurveTo(r * 0.3, -r * 0.4, r * 0.34, r * 0.14);
        c.closePath();
      }, p[1], ink, 1.05);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.32, r * 0.02);
        c.quadraticCurveTo(0, r * 0.14, r * 0.32, r * 0.02);
      }, p[2], 1.2);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, 0, -r * 0.14, r * 0.12, r * 0.05, 5, 0);
      }, p[3], ink, 0.6);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.22, r * 0.068, ink);
      break;
    }
    case 'starscope': {
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.28, r * 0.58);
        c.lineTo(0, r * 0.1);
        c.lineTo(r * 0.28, r * 0.58);
        c.moveTo(0, r * 0.1);
        c.lineTo(0, r * 0.58);
      }, p[3], 1.2);
      ctx.save();
      ctx.translate(0, -r * 0.16);
      ctx.rotate(-0.42 + sway * 0.25);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.17, r * 1, r * 0.34, r * 0.1), p[1], ink, 1);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.46, 0, r * 0.1, r * 0.19), p[2], ink, 0.8);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.2, r * 0.12, r * 0.4, r * 0.05), p[3], ink, 0.8);
      eyes(ctx, r, -r * 0.16, r * 0.08, 0, r * 0.058, ink);
      ctx.restore();
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, -r * 0.42, -r * 0.42, r * 0.13, r * 0.055, 5, 0);
      }, p[3], ink, 0.55);
      dot(ctx, r * 0.32, -r * 0.48, r * 0.075, p[2], 0.16);
      break;
    }
    case 'bigfoot': {
      dot(ctx, 0, 0, r * 0.8, p[0], 0.12);
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.26, r * 0.54, r * 0.26, r * 0.14), p[3], ink, 1);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.26, r * 0.54, r * 0.26, r * 0.14), p[3], ink, 1);
      fillShape(ctx, r, (c) => {
        c.moveTo(0, -r * 0.56);
        c.quadraticCurveTo(r * 0.52, -r * 0.4, r * 0.42, r * 0.12);
        c.quadraticCurveTo(r * 0.38, r * 0.48, 0, r * 0.46);
        c.quadraticCurveTo(-r * 0.38, r * 0.48, -r * 0.42, r * 0.12);
        c.quadraticCurveTo(-r * 0.52, -r * 0.4, 0, -r * 0.56);
        c.closePath();
      }, p[1], ink, 1.1);
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.16, r * 0.24, r * 0.22), p[2], ink, 0.7);
      for (const fx of [-0.36, -0.24, 0.24, 0.36]) {
        fillShape(ctx, r, (c) => poly(c, [[fx * r, -r * 0.34], [fx * r + Math.sign(fx) * r * 0.12, -r * 0.52], [fx * r + Math.sign(fx) * r * 0.14, -r * 0.26]]), p[1], ink, 0.55);
      }
      eyes(ctx, r, -r * 0.15, r * 0.15, -r * 0.14, r * 0.075, ink);
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.06, r * 0.12, r * 0.07), p[2], ink, 0.55);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.2, r * 0.26);
        c.quadraticCurveTo(0, r * 0.34, r * 0.2, r * 0.26);
      }, ink, 0.65);
      dot(ctx, 0, 0, r * 0.86, p[0], 0.1);
      break;
    }
    default:
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), p[1], ink, 1);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.05, r * 0.07, ink);
  }
}

/* ------------------------------------------------------------------ */
/* CINEMA                                                              */
/* ------------------------------------------------------------------ */

function drawCinema(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const time = reduced ? 0 : t;
  const sway = reduced ? 0 : osc(time, 2.7, phase) * 0.07;
  switch (form) {
    case 'ticket': {
      ctx.save();
      ctx.rotate(-0.08 + sway * 0.3);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.34, r * 1.12, r * 0.68, r * 0.1), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => circle(c, -r * 0.56, 0, r * 0.1), p[2], ink, 0.7);
      fillShape(ctx, r, (c) => circle(c, r * 0.56, 0, r * 0.1), p[2], ink, 0.7);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.28, -r * 0.24);
        c.lineTo(r * 0.28, r * 0.24);
      }, p[2], 0.7);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, -r * 0.14, 0, r * 0.13, r * 0.055, 5, 0);
      }, p[2], ink, 0.5);
      eyes(ctx, r, -r * 0.3, -r * 0.02, -r * 0.1, r * 0.065, ink);
      ctx.restore();
      break;
    }
    case 'popcorn': {
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.34, -r * 0.06], [r * 0.34, -r * 0.06], [r * 0.26, r * 0.54], [-r * 0.26, r * 0.54]]), p[2], ink, 1.05);
      for (const sx of [-0.17, 0.17]) {
        line(ctx, r, (c) => {
          c.moveTo(sx * r, -r * 0.02);
          c.lineTo(sx * r * 0.8, r * 0.52);
        }, p[3], 0.9);
      }
      const puffs: [number, number, number][] = [[-0.24, -0.22, 0.19], [0, -0.34, 0.24], [0.24, -0.2, 0.19], [0.1, -0.06, 0.15], [-0.1, -0.06, 0.15]];
      for (const [x, y, rad] of puffs) fillShape(ctx, r, (c) => circle(c, x * r, y * r, rad * r), p[1], ink, 0.8);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.32, r * 0.11), p[0], ink, 0.65);
      eyes(ctx, r, -r * 0.1, r * 0.1, -r * 0.34, r * 0.06, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.08, -r * 0.22);
        c.quadraticCurveTo(0, -r * 0.16, r * 0.08, -r * 0.22);
      }, ink, 0.55);
      break;
    }
    case 'clapper': {
      ctx.save();
      ctx.rotate(-0.05 + sway * 0.25);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.48, -r * 0.18, r * 0.96, r * 0.68, r * 0.08), p[1], ink, 1.05);
      ctx.save();
      ctx.translate(-r * 0.48, -r * 0.26);
      ctx.rotate(-0.12 + (reduced ? 0 : osc(time, 2.4, phase) * 0.06));
      fillShape(ctx, r, (c) => rrect(c, 0, 0, r * 0.96, r * 0.17, r * 0.04), p[2], ink, 0.9);
      for (let i = 0; i < 4; i++) {
        line(ctx, r, (c) => {
          c.moveTo(r * (0.14 + i * 0.22), 0);
          c.lineTo(r * (0.04 + i * 0.22), r * 0.17);
        }, p[3], 0.8);
      }
      ctx.restore();
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.17, r * 0.25), p[2], ink, 0.95);
      eyes(ctx, r, -r * 0.09, r * 0.09, r * 0.12, r * 0.06, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.07, r * 0.27);
        c.quadraticCurveTo(0, r * 0.33, r * 0.07, r * 0.27);
      }, ink, 0.55);
      ctx.restore();
      break;
    }
    case 'glasses': {
      const bob = reduced ? 0 : osc(time, 2.5, phase) * r * 0.025;
      ctx.translate(0, bob);
      fillShape(ctx, r, (c) => circle(c, -r * 0.27, -r * 0.04, r * 0.24), p[2], ink, 1);
      fillShape(ctx, r, (c) => circle(c, r * 0.27, -r * 0.04, r * 0.24), p[2], ink, 1);
      line(ctx, r, (c) => circle(c, -r * 0.27, -r * 0.04, r * 0.24), p[1], 1.7);
      line(ctx, r, (c) => circle(c, r * 0.27, -r * 0.04, r * 0.24), p[1], 1.7);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.04, -r * 0.08);
        c.quadraticCurveTo(0, -r * 0.16, r * 0.04, -r * 0.08);
      }, p[1], 1.4);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.51, -r * 0.08);
        c.lineTo(-r * 0.62, -r * 0.18);
        c.moveTo(r * 0.51, -r * 0.08);
        c.lineTo(r * 0.62, -r * 0.18);
      }, p[1], 1.2);
      eyes(ctx, r, -r * 0.3, r * 0.24, -r * 0.04, r * 0.07, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.16, r * 0.36);
        c.quadraticCurveTo(0, r * 0.5, r * 0.16, r * 0.36);
      }, ink, 0.7);
      dot(ctx, -r * 0.38, r * 0.16, r * 0.075, p[1], 0.16);
      dot(ctx, r * 0.38, r * 0.16, r * 0.075, p[1], 0.16);
      break;
    }
    case 'reel': {
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.58), p[0], ink, 1.1);
      line(ctx, r, (c) => circle(c, 0, 0, r * 0.5), p[1], 1.5);
      const rot = reduced ? 0 : osc(time, 2.1, phase) * 0.35;
      ctx.save();
      ctx.rotate(rot);
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * TAU) / 5;
        fillShape(ctx, r, (c) => circle(c, Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32, r * 0.1), p[2], ink, 0.75);
      }
      ctx.restore();
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.12), p[3], ink, 0.7);
      eyes(ctx, r, -r * 0.045, r * 0.045, -r * 0.01, r * 0.032, ink);
      dot(ctx, 0, 0, r * 0.68, p[1], 0.12);
      break;
    }
    case 'screenstar': {
      fillShape(ctx, r, (c) => rrect(c, -r * 0.6, -r * 0.42, r * 1.2, r * 0.8, r * 0.1), p[1], ink, 1.1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.32, r * 1, r * 0.6, r * 0.06), p[2], ink, 0.8);
      const pulse = reduced ? 1 : 1 + osc(time, 2.2, phase) * 0.06;
      ctx.save();
      ctx.scale(pulse, pulse);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, 0, -r * 0.02, r * 0.24, r * 0.11, 5, 0);
      }, p[3], ink, 0.8);
      ctx.restore();
      eyes(ctx, r, -r * 0.075, r * 0.075, -r * 0.03, r * 0.052, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.1, r * 0.48);
        c.lineTo(-r * 0.14, r * 0.56);
        c.moveTo(r * 0.1, r * 0.48);
        c.lineTo(r * 0.14, r * 0.56);
      }, ink, 0.9);
      dot(ctx, 0, 0, r * 0.7, p[3], 0.12);
      break;
    }
    case 'camera': {
      fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.24, r * 1, r * 0.62, r * 0.12), p[0], ink, 1.05);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.24, -r * 0.4, r * 0.48, r * 0.18, r * 0.05), p[1], ink, 0.9);
      fillShape(ctx, r, (c) => rrect(c, r * 0.24, -r * 0.34, r * 0.16, r * 0.12, r * 0.03), p[2], ink, 0.7);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.3), p[2], ink, 1);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.19), p[3], ink, 0.75);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.085), p[0], ink, 0.55);
      eyes(ctx, r, -r * 0.33, -r * 0.19, -r * 0.02, r * 0.05, ink);
      dot(ctx, r * 0.36, r * 0.04, r * 0.055, p[2], 0.16);
      break;
    }
    case 'projector': {
      fillShape(ctx, r, (c) => rrect(c, -r * 0.48, -r * 0.2, r * 0.96, r * 0.68, r * 0.1), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => circle(c, -r * 0.4, -r * 0.28, r * 0.2), p[0], ink, 0.9);
      fillShape(ctx, r, (c) => circle(c, -r * 0.4, -r * 0.28, r * 0.09), p[3], ink, 0.6);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.3, r * 0.2), p[0], ink, 0.9);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.3, r * 0.09), p[3], ink, 0.6);
      ctx.save();
      ctx.translate(r * 0.4, r * 0.1);
      ctx.rotate(sway * 0.3);
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.24), p[3], ink, 0.95);
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.13), p[2], ink, 0.6);
      ctx.restore();
      eyes(ctx, r, -r * 0.22, r * 0.04, r * 0.12, r * 0.055, ink);
      dot(ctx, r * 0.62, r * 0.05, r * 0.11, p[2], 0.16);
      dot(ctx, r * 0.76, r * 0.0, r * 0.07, p[2], 0.12);
      break;
    }
    case 'directorhat': {
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.14, r * 0.5, r * 0.2), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.38, r * 0.12);
        c.quadraticCurveTo(-r * 0.34, -r * 0.34, 0, -r * 0.38);
        c.quadraticCurveTo(r * 0.22, -r * 0.34, r * 0.26, r * 0.08);
        c.closePath();
      }, p[1], ink, 1.05);
      fillShape(ctx, r, (c) => rrect(c, r * 0.18, r * 0.06, r * 0.4, r * 0.12, r * 0.06), p[1], ink, 0.9);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.33, r * 0.02);
        c.quadraticCurveTo(0, r * 0.12, r * 0.22, r * 0.0);
      }, p[2], 1.1);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, r * 0.02, -r * 0.14, r * 0.1, r * 0.045, 5, 0);
      }, p[2], ink, 0.5);
      eyes(ctx, r, -r * 0.16, r * 0.06, -r * 0.1, r * 0.055, ink);
      break;
    }
    case 'screenking': {
      dot(ctx, 0, 0, r * 0.78, p[0], 0.12);
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.36, -r * 0.42], [-r * 0.3, -r * 0.72], [-r * 0.12, -r * 0.54], [0, -r * 0.8], [r * 0.12, -r * 0.54], [r * 0.3, -r * 0.72], [r * 0.36, -r * 0.42]]), p[0], ink, 1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.58, -r * 0.4, r * 1.16, r * 0.86, r * 0.1), p[1], ink, 1.1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.47, -r * 0.3, r * 0.94, r * 0.64, r * 0.06), p[2], ink, 0.8);
      eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.04, r * 0.075, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.12, r * 0.14);
        c.quadraticCurveTo(0, r * 0.25, r * 0.12, r * 0.14);
      }, ink, 0.65);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, 0, -r * 0.06, r * 0.13, r * 0.055, 5, 0);
      }, p[0], ink, 0.5);
      dot(ctx, -r * 0.34, r * 0.22, r * 0.06, p[0], 0.16);
      dot(ctx, r * 0.34, r * 0.26, r * 0.05, p[0], 0.12);
      break;
    }
    default:
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), p[1], ink, 1);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.05, r * 0.07, ink);
  }
}

/* ------------------------------------------------------------------ */
/* NINJA                                                               */
/* ------------------------------------------------------------------ */

function drawNinja(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const time = reduced ? 0 : t;
  const sway = reduced ? 0 : osc(time, 2.9, phase) * 0.08;
  switch (form) {
    case 'littleninja': {
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.02, r * 0.5), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.02, r * 0.32, r * 0.22), p[2], ink, 0.75);
      eyes(ctx, r, -r * 0.13, r * 0.13, r * 0.01, r * 0.075, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.48, -r * 0.18);
        c.quadraticCurveTo(0, -r * 0.3, r * 0.48, -r * 0.18);
      }, p[3], 1.3);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.44, -r * 0.2);
        c.quadraticCurveTo(r * 0.62, -r * 0.34 + sway * r * 0.5, r * 0.72, -r * 0.14 + sway * r);
        c.moveTo(r * 0.44, -r * 0.18);
        c.quadraticCurveTo(r * 0.58, -r * 0.02 + sway * r * 0.4, r * 0.68, r * 0.08 + sway * r);
      }, p[3], 1.1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.08, -r * 0.26, r * 0.16, r * 0.12, r * 0.03), p[2], ink, 0.5);
      break;
    }
    case 'shuriken': {
      ctx.save();
      ctx.rotate((reduced ? 0.2 : time * 0.6) + sway);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, 0, 0, r * 0.64, r * 0.18, 4, 0);
      }, p[1], ink, 1.05);
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.17), p[2], ink, 0.75);
      ctx.restore();
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.09), p[3], ink, 0.55);
      eyes(ctx, r, -r * 0.035, r * 0.035, 0, r * 0.03, ink);
      dot(ctx, 0, 0, r * 0.42, p[1], 0.14);
      break;
    }
    case 'scroll': {
      ctx.save();
      ctx.rotate(-0.06 + sway * 0.3);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.48, -r * 0.3, r * 0.96, r * 0.62, r * 0.06), p[0], ink, 1.05);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.62, -r * 0.34, r * 0.16, r * 0.7, r * 0.08), p[1], ink, 0.9);
      fillShape(ctx, r, (c) => rrect(c, r * 0.46, -r * 0.34, r * 0.16, r * 0.7, r * 0.08), p[1], ink, 0.9);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.32, -r * 0.2);
        c.lineTo(r * 0.32, -r * 0.2);
        c.moveTo(-r * 0.32, r * 0.22);
        c.lineTo(r * 0.32, r * 0.22);
      }, p[2], 0.75);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.02, r * 0.07, ink);
      ctx.restore();
      fillShape(ctx, r, (c) => rrect(c, -r * 0.12, -r * 0.44, r * 0.24, r * 0.1, r * 0.04), p[2], ink, 0.65);
      break;
    }
    case 'smokepuff': {
      const drift = reduced ? 0 : osc(time, 2.4, phase) * r * 0.02;
      ctx.translate(0, -drift);
      const clouds: [number, number, number][] = [[-0.26, 0.1, 0.26], [0.24, 0.12, 0.24], [0, -0.1, 0.3], [-0.12, -0.24, 0.18], [0.16, -0.22, 0.17]];
      for (const [x, y, rad] of clouds) fillShape(ctx, r, (c) => circle(c, x * r, y * r, rad * r), p[0], ink, 0.95);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.02, r * 0.23), p[1], ink, 0.8);
      eyes(ctx, r, -r * 0.13, r * 0.13, -r * 0.04, r * 0.07, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.08, r * 0.08);
        c.quadraticCurveTo(0, r * 0.14, r * 0.08, r * 0.08);
      }, ink, 0.55);
      dot(ctx, r * 0.36, -r * 0.3, r * 0.08, p[2], 0.16);
      dot(ctx, -r * 0.38, -r * 0.18, r * 0.06, p[3], 0.14);
      break;
    }
    case 'drum': {
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.38, r * 0.42, r * 0.14), p[3], ink, 0.8);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.44, -r * 0.22, r * 0.88, r * 0.62, r * 0.16), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.22, r * 0.44, r * 0.16), p[0], ink, 0.9);
      line(ctx, r, (c) => ellipse(c, 0, -r * 0.22, r * 0.34, r * 0.1), p[2], 0.6);
      const tap = reduced ? 0 : Math.abs(osc(time, 1.6, phase));
      ctx.save();
      ctx.translate(-r * 0.34, -r * 0.54 + tap * r * 0.1);
      ctx.rotate(-0.62);
      line(ctx, r, (c) => {
        c.moveTo(0, r * 0.4);
        c.lineTo(0, -r * 0.2);
      }, p[3], 1.3);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.24, r * 0.075), p[2], ink, 0.6);
      ctx.restore();
      ctx.save();
      ctx.translate(r * 0.34, -r * 0.54 + (1 - tap) * r * 0.08);
      ctx.rotate(0.62);
      line(ctx, r, (c) => {
        c.moveTo(0, r * 0.4);
        c.lineTo(0, -r * 0.2);
      }, p[3], 1.3);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.24, r * 0.075), p[2], ink, 0.6);
      ctx.restore();
      eyes(ctx, r, -r * 0.14, r * 0.14, r * 0.12, r * 0.07, ink);
      break;
    }
    case 'mask': {
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.52, -r * 0.26);
        c.quadraticCurveTo(-r * 0.5, -r * 0.52, 0, -r * 0.5);
        c.quadraticCurveTo(r * 0.5, -r * 0.52, r * 0.52, -r * 0.26);
        c.quadraticCurveTo(r * 0.44, r * 0.2, 0, r * 0.42);
        c.quadraticCurveTo(-r * 0.44, r * 0.2, -r * 0.52, -r * 0.26);
        c.closePath();
      }, p[1], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.06, r * 0.34, r * 0.2), p[2], ink, 0.7);
      eyes(ctx, r, -r * 0.15, r * 0.15, -r * 0.06, r * 0.078, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.48, -r * 0.26);
        c.quadraticCurveTo(-r * 0.68, -r * 0.18 + sway * r, -r * 0.7, -r * 0.02 + sway * r * 2);
        c.moveTo(r * 0.48, -r * 0.26);
        c.quadraticCurveTo(r * 0.68, -r * 0.18 - sway * r, r * 0.7, -r * 0.02 - sway * r * 2);
      }, p[2], 0.95);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.1, r * 0.22);
        c.quadraticCurveTo(0, r * 0.14, r * 0.1, r * 0.22);
      }, ink, 0.55);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, 0, -r * 0.38, r * 0.08, r * 0.035, 5, 0);
      }, p[2], ink, 0.5);
      fillShape(ctx, r, (c) => circle(c, -r * 0.26, r * 0.12, r * 0.045), p[2], ink, 0.45);
      fillShape(ctx, r, (c) => circle(c, r * 0.26, r * 0.12, r * 0.045), p[2], ink, 0.45);
      dot(ctx, 0, 0, r * 0.62, p[2], 0.12);
      break;
    }
    case 'bamboo': {
      ctx.save();
      ctx.rotate(0.08 + sway * 0.4);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.14, -r * 0.24, r * 0.28, r * 0.84, r * 0.12), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.12, -r * 0.54, r * 0.24, r * 0.36, r * 0.1), p[1], ink, 1.05);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.15, -r * 0.16);
        c.lineTo(r * 0.15, -r * 0.16);
        c.moveTo(-r * 0.14, r * 0.22);
        c.lineTo(r * 0.14, r * 0.22);
      }, p[3], 0.85);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.1, -r * 0.44);
        c.quadraticCurveTo(-r * 0.56, -r * 0.62, -r * 0.48, -r * 0.24);
        c.quadraticCurveTo(-r * 0.26, -r * 0.26, -r * 0.1, -r * 0.44);
        c.closePath();
      }, p[0], ink, 0.85);
      fillShape(ctx, r, (c) => {
        c.moveTo(r * 0.1, -r * 0.2);
        c.quadraticCurveTo(r * 0.56, -r * 0.36, r * 0.46, r * 0.02);
        c.quadraticCurveTo(r * 0.26, -r * 0.04, r * 0.1, -r * 0.2);
        c.closePath();
      }, p[0], ink, 0.85);
      eyes(ctx, r, -r * 0.06, r * 0.06, r * 0.02, r * 0.048, ink);
      ctx.restore();
      break;
    }
    case 'crane': {
      const flap = reduced ? 0 : osc(time, 2.4, phase) * 0.12;
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.06, r * 0.08);
        c.lineTo(-r * 0.28, r * 0.44);
        c.moveTo(r * 0.06, r * 0.08);
        c.lineTo(r * 0.24, r * 0.44);
      }, p[3], 0.9);
      ctx.save();
      ctx.rotate(-0.28 - flap * 0.5);
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.04, 0], [-r * 0.62, -r * 0.3], [-r * 0.22, r * 0.14]]), p[2], ink, 0.95);
      ctx.restore();
      ctx.save();
      ctx.rotate(0.28 + flap * 0.5);
      fillShape(ctx, r, (c) => poly(c, [[r * 0.04, 0], [r * 0.62, -r * 0.3], [r * 0.22, r * 0.14]]), p[1], ink, 0.95);
      ctx.restore();
      fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.24], [r * 0.2, r * 0.2], [0, r * 0.42], [-r * 0.2, r * 0.2]]), p[0], ink, 1);
      line(ctx, r, (c) => {
        c.moveTo(0, -r * 0.22);
        c.lineTo(-r * 0.04, -r * 0.52);
        c.lineTo(r * 0.14, -r * 0.56);
      }, p[3], 1);
      eyes(ctx, r, -r * 0.06, r * 0.06, r * 0.12, r * 0.048, ink);
      dot(ctx, 0, 0, r * 0.66, p[2], 0.1);
      break;
    }
    case 'shadowclone': {
      dot(ctx, 0, 0, r * 0.76, p[2], 0.14);
      fillShape(ctx, r, (c) => {
        c.moveTo(0, -r * 0.52);
        c.quadraticCurveTo(r * 0.48, -r * 0.4, r * 0.44, r * 0.18);
        c.quadraticCurveTo(r * 0.32, r * 0.56, 0, r * 0.5);
        c.quadraticCurveTo(-r * 0.32, r * 0.56, -r * 0.44, r * 0.18);
        c.quadraticCurveTo(-r * 0.48, -r * 0.4, 0, -r * 0.52);
        c.closePath();
      }, p[0], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.14, r * 0.3, r * 0.16), p[1], ink, 0.75);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.42, r * 0.14);
        c.quadraticCurveTo(0, r * 0.26, r * 0.42, r * 0.14);
      }, p[2], 1);
      fillShape(ctx, r, (c) => circle(c, r * 0.12, -r * 0.14, r * 0.13), p[3], ink, 0.75);
      fillShape(ctx, r, (c) => circle(c, r * 0.12, -r * 0.14, r * 0.055), ink, ink, 0.3);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.16, -r * 0.12);
        c.lineTo(-r * 0.04, -r * 0.1);
      }, p[2], 0.8);
      dot(ctx, r * 0.12, -r * 0.14, r * 0.24, p[3], 0.16);
      break;
    }
    case 'grandmaster': {
      dot(ctx, 0, 0, r * 0.8, p[2], 0.12);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.32, -r * 0.44, r * 0.64, r * 0.94, r * 0.24), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.06, r * 0.25, r * 0.18), p[0], ink, 0.75);
      eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.08, r * 0.07, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.3, -r * 0.3);
        c.quadraticCurveTo(0, -r * 0.38, r * 0.3, -r * 0.3);
      }, p[2], 1.2);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.28, -r * 0.3);
        c.quadraticCurveTo(r * 0.58, -r * 0.46 + sway * r, r * 0.7, -r * 0.2 + sway * r * 1.5);
        c.moveTo(r * 0.28, -r * 0.28);
        c.quadraticCurveTo(r * 0.56, -r * 0.2 + sway * r, r * 0.66, r * 0.08 + sway * r * 1.5);
      }, p[2], 1.15);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, 0, r * 0.26, r * 0.12, r * 0.05, 5, 0);
      }, p[2], ink, 0.6);
      dot(ctx, -r * 0.38, -r * 0.24, r * 0.07, p[2], 0.16);
      dot(ctx, r * 0.4, -r * 0.34, r * 0.06, p[2], 0.12);
      break;
    }
    default:
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), p[1], ink, 1);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.05, r * 0.07, ink);
  }
}

/* ------------------------------------------------------------------ */
/* CLINIC                                                              */
/* ------------------------------------------------------------------ */

function drawClinic(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const time = reduced ? 0 : t;
  const sway = reduced ? 0 : osc(time, 2.6, phase) * 0.07;
  switch (form) {
    case 'docdot': {
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), p[0], ink, 1.05);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.44, r * 0.16), p[2], ink, 0.85);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.16, -r * 0.44);
        c.lineTo(r * 0.16, -r * 0.44);
      }, p[1], 1.4);
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.38, r * 0.34, r * 0.18), p[1], ink, 0.85);
      eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.06, r * 0.075, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.09, r * 0.14);
        c.quadraticCurveTo(0, r * 0.2, r * 0.09, r * 0.14);
      }, ink, 0.55);
      dot(ctx, 0, -r * 0.06, r * 0.62, p[1], 0.12);
      break;
    }
    case 'nursenice': {
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.02, r * 0.48), p[0], ink, 1.05);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.34, -r * 0.26);
        c.quadraticCurveTo(-r * 0.32, -r * 0.6, 0, -r * 0.6);
        c.quadraticCurveTo(r * 0.32, -r * 0.6, r * 0.34, -r * 0.26);
        c.closePath();
      }, p[2], ink, 0.95);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.05, -r * 0.54, r * 0.1, r * 0.22, r * 0.02), p[3], ink, 0.45);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.13, -r * 0.47, r * 0.26, r * 0.08, r * 0.02), p[3], ink, 0.45);
      eyes(ctx, r, -r * 0.15, r * 0.15, -r * 0.02, r * 0.075, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.09, r * 0.18);
        c.quadraticCurveTo(0, r * 0.25, r * 0.09, r * 0.18);
      }, ink, 0.6);
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.42, r * 0.32, r * 0.14), p[1], ink, 0.8);
      dot(ctx, -r * 0.26, r * 0.1, r * 0.06, p[1], 0.16);
      dot(ctx, r * 0.26, r * 0.1, r * 0.06, p[1], 0.16);
      break;
    }
    case 'pill': {
      ctx.save();
      ctx.rotate(-0.36 + sway * 0.4);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.52, -r * 0.26, r * 1.04, r * 0.52, r * 0.26), p[0], ink, 1.05);
      fillShape(ctx, r, (c) => {
        c.moveTo(0, -r * 0.26);
        c.lineTo(-r * 0.26, -r * 0.26);
        c.quadraticCurveTo(-r * 0.52, -r * 0.26, -r * 0.52, 0);
        c.quadraticCurveTo(-r * 0.52, r * 0.26, -r * 0.26, r * 0.26);
        c.lineTo(0, r * 0.26);
        c.closePath();
      }, p[2], ink, 0.8);
      line(ctx, r, (c) => {
        c.moveTo(0, -r * 0.24);
        c.lineTo(0, r * 0.24);
      }, ink, 0.7);
      eyes(ctx, r, r * 0.14, r * 0.34, -r * 0.04, r * 0.065, ink);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.17, r * 0.1);
        c.quadraticCurveTo(r * 0.24, r * 0.15, r * 0.31, r * 0.1);
      }, ink, 0.5);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.38, -r * 0.12);
        c.quadraticCurveTo(-r * 0.32, -r * 0.18, -r * 0.24, -r * 0.14);
      }, p[3], 0.7);
      fillShape(ctx, r, (c) => circle(c, r * 0.18, r * 0.12, r * 0.04), p[2], ink, 0.35);
      fillShape(ctx, r, (c) => circle(c, r * 0.3, r * 0.12, r * 0.04), p[2], ink, 0.35);
      ctx.restore();
      dot(ctx, -r * 0.2, -r * 0.1, r * 0.08, p[3], 0.14);
      break;
    }
    case 'bandage': {
      ctx.save();
      ctx.rotate(-0.62 + sway * 0.3);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.54, -r * 0.15, r * 1.08, r * 0.3, r * 0.1), p[1], ink, 1);
      ctx.restore();
      ctx.save();
      ctx.rotate(0.62 - sway * 0.3);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.54, -r * 0.15, r * 1.08, r * 0.3, r * 0.1), p[1], ink, 1);
      ctx.restore();
      fillShape(ctx, r, (c) => rrect(c, -r * 0.22, -r * 0.22, r * 0.44, r * 0.44, r * 0.08), p[0], ink, 0.8);
      for (const [x, y] of [[-0.1, -0.1], [0.1, 0.1], [0.1, -0.1], [-0.1, 0.1]]) {
        fillShape(ctx, r, (c) => circle(c, x * r, y * r, r * 0.025), p[2], ink, 0.3);
      }
      eyes(ctx, r, -r * 0.09, r * 0.09, -r * 0.02, r * 0.06, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.05, r * 0.09);
        c.quadraticCurveTo(0, r * 0.13, r * 0.05, r * 0.09);
      }, ink, 0.5);
      break;
    }
    case 'heartbeat': {
      const beat = reduced ? 0 : osc(time, 1.5, phase) * r * 0.025;
      ctx.translate(0, -beat);
      fillShape(ctx, r, (c) => {
        c.moveTo(0, r * 0.52);
        c.bezierCurveTo(-r * 0.64, r * 0.12, -r * 0.54, -r * 0.44, -r * 0.2, -r * 0.44);
        c.quadraticCurveTo(-r * 0.05, -r * 0.44, 0, -r * 0.24);
        c.quadraticCurveTo(r * 0.05, -r * 0.44, r * 0.2, -r * 0.44);
        c.bezierCurveTo(r * 0.54, -r * 0.44, r * 0.64, r * 0.12, 0, r * 0.52);
        c.closePath();
      }, p[1], ink, 1.1);
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.22, -r * 0.22, r * 0.1, r * 0.055), p[0], ink, 0.3);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.45, r * 0.04);
        c.lineTo(-r * 0.22, r * 0.04);
        c.lineTo(-r * 0.12, -r * 0.1);
        c.lineTo(0, r * 0.2);
        c.lineTo(r * 0.12, -r * 0.08);
        c.lineTo(r * 0.22, r * 0.04);
        c.lineTo(r * 0.45, r * 0.04);
      }, p[2], 1);
      eyes(ctx, r, -r * 0.14, r * 0.14, r * 0.06, r * 0.065, ink);
      fillShape(ctx, r, (c) => circle(c, -r * 0.34, r * 0.18, r * 0.045), p[2], ink, 0.4);
      fillShape(ctx, r, (c) => circle(c, r * 0.34, r * 0.18, r * 0.045), p[2], ink, 0.4);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.08, r * 0.28);
        c.quadraticCurveTo(0, r * 0.33, r * 0.08, r * 0.28);
      }, ink, 0.5);
      dot(ctx, 0, 0, r * 0.68, p[0], 0.12);
      break;
    }
    case 'tooth': {
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.38, -r * 0.36);
        c.quadraticCurveTo(-r * 0.36, -r * 0.56, 0, -r * 0.54);
        c.quadraticCurveTo(r * 0.36, -r * 0.56, r * 0.38, -r * 0.36);
        c.quadraticCurveTo(r * 0.44, r * 0.02, r * 0.26, r * 0.08);
        c.quadraticCurveTo(r * 0.12, r * 0.14, r * 0.1, r * 0.52);
        c.quadraticCurveTo(0, r * 0.62, -r * 0.1, r * 0.52);
        c.quadraticCurveTo(-r * 0.12, r * 0.14, -r * 0.26, r * 0.08);
        c.quadraticCurveTo(-r * 0.44, r * 0.02, -r * 0.38, -r * 0.36);
        c.closePath();
      }, p[0], ink, 1.05);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.16, r * 0.07, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.16, r * 0.04);
        c.quadraticCurveTo(0, r * 0.22, r * 0.16, r * 0.04);
      }, ink, 0.8);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.22, -r * 0.32);
        c.quadraticCurveTo(-r * 0.14, -r * 0.4, -r * 0.04, -r * 0.34);
      }, p[2], 0.75);
      fillShape(ctx, r, (c) => circle(c, -r * 0.3, r * 0.16, r * 0.055), p[1], ink, 0.4);
      fillShape(ctx, r, (c) => circle(c, r * 0.3, r * 0.16, r * 0.055), p[1], ink, 0.4);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, r * 0.3, -r * 0.38, r * 0.1, r * 0.045, 4, 0);
      }, p[2], ink, 0.5);
      dot(ctx, r * 0.32, -r * 0.42, r * 0.13, p[2], 0.16);
      break;
    }
    case 'stetho': {
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.38, -r * 0.44);
        c.lineTo(-r * 0.38, -r * 0.14);
        c.quadraticCurveTo(-r * 0.38, r * 0.28, 0, r * 0.28);
        c.quadraticCurveTo(r * 0.38, r * 0.28, r * 0.38, -r * 0.14);
        c.lineTo(r * 0.38, -r * 0.44);
      }, p[2], 2);
      fillShape(ctx, r, (c) => circle(c, -r * 0.38, -r * 0.46, r * 0.075), p[1], ink, 0.7);
      fillShape(ctx, r, (c) => circle(c, r * 0.38, -r * 0.46, r * 0.075), p[1], ink, 0.7);
      ctx.save();
      ctx.translate(0, r * 0.36 + sway * r * 0.2);
      line(ctx, r, (c) => {
        c.moveTo(0, -r * 0.1);
        c.lineTo(0, r * 0.06);
      }, p[2], 1.6);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.16, r * 0.22), p[1], ink, 1);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.16, r * 0.13), p[0], ink, 0.65);
      eyes(ctx, r, -r * 0.085, r * 0.085, r * 0.14, r * 0.05, ink);
      ctx.restore();
      dot(ctx, 0, 0, r * 0.66, p[1], 0.12);
      break;
    }
    case 'xray': {
      fillShape(ctx, r, (c) => rrect(c, -r * 0.44, -r * 0.48, r * 0.88, r * 0.96, r * 0.08), p[2], ink, 1.05);
      line(ctx, r, (c) => {
        c.setLineDash([r * 0.08, r * 0.06]);
        rrect(c, -r * 0.34, -r * 0.38, r * 0.68, r * 0.76, r * 0.04);
        c.setLineDash([]);
      }, p[1], 1.3);
      line(ctx, r, (c) => {
        c.moveTo(0, -r * 0.28);
        c.lineTo(0, r * 0.28);
        c.moveTo(-r * 0.2, -r * 0.16);
        c.lineTo(r * 0.2, -r * 0.16);
        c.moveTo(-r * 0.2, r * 0.02);
        c.lineTo(r * 0.2, r * 0.02);
        c.moveTo(-r * 0.16, r * 0.2);
        c.lineTo(r * 0.16, r * 0.2);
      }, p[0], 0.65);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.4, r * 0.12), p[1], ink, 0.55);
      eyes(ctx, r, -r * 0.11, r * 0.11, -r * 0.06, r * 0.055, p[3]);
      dot(ctx, 0, 0, r * 0.64, p[1], 0.14);
      break;
    }
    case 'microbe': {
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.44), p[1], ink, 1.05);
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8 + (reduced ? 0 : osc(time, 2.2, phase) * 0.1);
        line(ctx, r, (c) => {
          c.moveTo(Math.cos(a) * r * 0.43, Math.sin(a) * r * 0.43);
          c.lineTo(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56);
        }, p[3], 0.8);
      }
      const dots: [number, number][] = [[-0.26, -0.16], [0.26, -0.14], [-0.18, 0.3], [0.2, 0.24]];
      for (const [x, y] of dots) fillShape(ctx, r, (c) => circle(c, x * r, y * r, r * 0.065), p[2], ink, 0.55);
      eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.02, r * 0.068, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.08, r * 0.14);
        c.quadraticCurveTo(0, r * 0.19, r * 0.08, r * 0.14);
      }, ink, 0.5);
      dot(ctx, 0, 0, r * 0.68, p[0], 0.14);
      break;
    }
    case 'cure': {
      dot(ctx, 0, 0, r * 0.78, p[1], 0.12);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.14, -r * 0.5, r * 0.28, r * 0.22, r * 0.05), p[2], ink, 0.85);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.1, r * 0.48), p[0], ink, 1.1);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.38, r * 0.2);
        c.quadraticCurveTo(-r * 0.32, r * 0.48, 0, r * 0.52);
        c.quadraticCurveTo(r * 0.32, r * 0.48, r * 0.38, r * 0.2);
        c.quadraticCurveTo(0, r * 0.34, -r * 0.38, r * 0.2);
        c.closePath();
      }, p[1], ink, 0.65);
      eyes(ctx, r, -r * 0.15, r * 0.15, 0, r * 0.075, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.09, r * 0.16);
        c.quadraticCurveTo(0, r * 0.22, r * 0.09, r * 0.16);
      }, ink, 0.55);
      fillShape(ctx, r, (c) => {
        c.moveTo(r * 0.28, -r * 0.52);
        c.quadraticCurveTo(r * 0.46, -r * 0.28, r * 0.28, -r * 0.2);
        c.quadraticCurveTo(r * 0.1, -r * 0.28, r * 0.28, -r * 0.52);
        c.closePath();
      }, p[2], ink, 0.75);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.24, -r * 0.34, r * 0.05, r * 0.1), p[3], ink, 0.35);
      dot(ctx, -r * 0.32, r * 0.3, r * 0.06, p[2], 0.16);
      break;
    }
    default:
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), p[1], ink, 1);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.05, r * 0.07, ink);
  }
}

/* ------------------------------------------------------------------ */
/* DETECTIVE                                                           */
/* ------------------------------------------------------------------ */

function drawDetective(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const time = reduced ? 0 : t;
  const sway = reduced ? 0 : osc(time, 2.8, phase) * 0.07;
  switch (form) {
    case 'detectivedot': {
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.46), p[0], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.32, r * 0.52, r * 0.2), p[2], ink, 1);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.28, -r * 0.34);
        c.quadraticCurveTo(-r * 0.24, -r * 0.58, r * 0.02, -r * 0.58);
        c.quadraticCurveTo(r * 0.26, -r * 0.56, r * 0.3, -r * 0.36);
        c.closePath();
      }, p[2], ink, 0.9);
      eyes(ctx, r, -r * 0.15, r * 0.15, r * 0.04, r * 0.075, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.08, r * 0.22);
        c.quadraticCurveTo(0, r * 0.28, r * 0.08, r * 0.22);
      }, ink, 0.55);
      dot(ctx, 0, 0, r * 0.66, p[1], 0.12);
      break;
    }
    case 'magnifier': {
      ctx.save();
      ctx.rotate(-0.18 + sway * 0.3);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.26, r * 0.26);
        c.lineTo(r * 0.58, r * 0.6);
      }, p[3], 2.2);
      fillShape(ctx, r, (c) => circle(c, -r * 0.1, -r * 0.1, r * 0.38), p[2], ink, 1.05);
      line(ctx, r, (c) => circle(c, -r * 0.1, -r * 0.1, r * 0.38), p[1], 1.7);
      eyes(ctx, r, -r * 0.23, r * 0.03, -r * 0.1, r * 0.065, ink);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.34, -r * 0.28);
        c.quadraticCurveTo(-r * 0.26, -r * 0.38, -r * 0.14, -r * 0.4);
      }, p[3], 0.8);
      fillShape(ctx, r, (c) => circle(c, -r * 0.2, -r * 0.2, r * 0.045), p[3], ink, 0.35);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.28, r * 0.32, r * 0.09, r * 0.06), p[3], ink, 0.4);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.12, r * 0.36);
        c.lineTo(r * 0.36, r * 0.36);
      }, p[1], 0.6);
      ctx.restore();
      dot(ctx, -r * 0.1, -r * 0.1, r * 0.52, p[2], 0.12);
      break;
    }
    case 'footprint': {
      ctx.save();
      ctx.rotate(-0.18 + sway * 0.25);
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.2, r * 0.2, r * 0.16, r * 0.24), p[1], ink, 0.9);
      for (let i = 0; i < 3; i++) fillShape(ctx, r, (c) => circle(c, -r * (0.3 - i * 0.1), -r * (0.16 - i * 0.05), r * 0.055), p[1], ink, 0.6);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.2, -r * 0.12, r * 0.18, r * 0.26), p[1], ink, 1);
      eyes(ctx, r, r * 0.1, r * 0.3, -r * 0.22, r * 0.06, p[3]);
      for (let i = 0; i < 3; i++) fillShape(ctx, r, (c) => circle(c, r * (0.06 + i * 0.13), -r * (0.44 - i * 0.02), r * 0.06), p[1], ink, 0.6);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.1, -r * 0.08);
        c.quadraticCurveTo(r * 0.2, r * 0.0, r * 0.3, -r * 0.08);
      }, ink, 0.5);
      ctx.restore();
      break;
    }
    case 'keyhole': {
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.12, r * 0.4), p[1], ink, 1.1);
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.18, r * 0.14], [r * 0.18, r * 0.14], [r * 0.28, r * 0.58], [-r * 0.28, r * 0.58]]), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.17), p[3], ink, 0.8);
      fillShape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.08], [r * 0.08, r * 0.08], [r * 0.13, r * 0.36], [-r * 0.13, r * 0.36]]), p[3], ink, 0.7);
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.065), p[2], ink, 0.5);
      dot(ctx, 0, 0, r * 0.64, p[1], 0.12);
      break;
    }
    case 'cluenote': {
      ctx.save();
      ctx.rotate(-0.08 + sway * 0.35);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.44, -r * 0.48, r * 0.84, r * 0.96, r * 0.06), p[0], ink, 1.05);
      fillShape(ctx, r, (c) => poly(c, [[r * 0.2, -r * 0.48], [r * 0.4, -r * 0.28], [r * 0.2, -r * 0.28]]), p[1], ink, 0.8);
      for (let i = 0; i < 3; i++) {
        line(ctx, r, (c) => {
          c.moveTo(-r * 0.3, -r * 0.1 + i * r * 0.16);
          c.lineTo(r * (0.1 + (i % 2) * 0.12), -r * 0.1 + i * r * 0.16);
        }, p[3], 0.65);
      }
      eyes(ctx, r, -r * 0.2, r * 0.02, r * 0.05, r * 0.06, ink);
      fillShape(ctx, r, (c) => circle(c, -r * 0.08, -r * 0.52, r * 0.1), p[2], ink, 0.85);
      fillShape(ctx, r, (c) => circle(c, -r * 0.11, -r * 0.56, r * 0.03), p[0], ink, 0.25);
      ctx.restore();
      break;
    }
    case 'lock': {
      line(ctx, r, (c) => {
        c.arc(0, -r * 0.14, r * 0.3, Math.PI, TAU);
      }, p[2], 1.8);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.44, -r * 0.14, r * 0.88, r * 0.66, r * 0.14), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.17, r * 0.24), p[0], ink, 0.9);
      line(ctx, r, (c) => circle(c, 0, r * 0.17, r * 0.16), p[2], 0.65);
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        line(ctx, r, (c) => {
          c.moveTo(Math.cos(a) * r * 0.16, r * 0.17 + Math.sin(a) * r * 0.16);
          c.lineTo(Math.cos(a) * r * 0.2, r * 0.17 + Math.sin(a) * r * 0.2);
        }, p[3], 0.4);
      }
      eyes(ctx, r, -r * 0.085, r * 0.085, r * 0.16, r * 0.05, ink);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.3, r * 0.045), p[2], ink, 0.45);
      break;
    }
    case 'shadowspy': {
      dot(ctx, 0, 0, r * 0.64, p[2], 0.12);
      fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.16, r * 0.36, r * 0.3), p[0], ink, 1.05);
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.32, r * 0.12);
        c.quadraticCurveTo(-r * 0.36, r * 0.42, 0, r * 0.48);
        c.quadraticCurveTo(r * 0.36, r * 0.42, r * 0.32, r * 0.12);
        c.closePath();
      }, p[1], ink, 0.95);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.3, -r * 0.64, r * 0.6, r * 0.44, r * 0.08), p[1], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.2, r * 0.5, r * 0.11), p[1], ink, 1);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.3, -r * 0.32);
        c.lineTo(r * 0.3, -r * 0.32);
      }, p[2], 1);
      eyes(ctx, r, -r * 0.13, r * 0.13, r * 0.1, r * 0.07, p[3]);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.07, r * 0.27);
        c.quadraticCurveTo(0, r * 0.32, r * 0.07, r * 0.27);
      }, ink, 0.5);
      break;
    }
    case 'safe': {
      fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.42, r * 1.0, r * 0.88, r * 0.1), p[0], ink, 1.1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.38, -r * 0.3, r * 0.76, r * 0.64, r * 0.06), p[1], ink, 0.85);
      fillShape(ctx, r, (c) => circle(c, -r * 0.06, 0, r * 0.23), p[2], ink, 0.95);
      line(ctx, r, (c) => circle(c, -r * 0.06, 0, r * 0.15), p[3], 0.65);
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8;
        line(ctx, r, (c) => {
          c.moveTo(-r * 0.06 + Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16);
          c.lineTo(-r * 0.06 + Math.cos(a) * r * 0.21, Math.sin(a) * r * 0.21);
        }, p[3], 0.4);
      }
      fillShape(ctx, r, (c) => circle(c, -r * 0.06, 0, r * 0.06), p[0], ink, 0.45);
      fillShape(ctx, r, (c) => rrect(c, r * 0.26, -r * 0.12, r * 0.1, r * 0.24, r * 0.05), p[3], ink, 0.65);
      eyes(ctx, r, -r * 0.13, r * 0.01, -r * 0.12, r * 0.05, ink);
      dot(ctx, 0, 0, r * 0.68, p[2], 0.12);
      break;
    }
    case 'clueboard': {
      ctx.save();
      ctx.rotate(-0.04 + sway * 0.2);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.58, -r * 0.46, r * 1.16, r * 0.92, r * 0.08), p[1], ink, 1.1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.38, r * 1.0, r * 0.76, r * 0.05), p[0], ink, 0.75);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.28, -r * 0.16);
        c.lineTo(r * 0.04, r * 0.06);
        c.lineTo(r * 0.3, -r * 0.12);
      }, p[3], 0.85);
      fillShape(ctx, r, (c) => circle(c, -r * 0.28, -r * 0.16, r * 0.08), p[2], ink, 0.65);
      fillShape(ctx, r, (c) => circle(c, r * 0.04, r * 0.06, r * 0.08), p[2], ink, 0.65);
      fillShape(ctx, r, (c) => circle(c, r * 0.3, -r * 0.12, r * 0.08), p[3], ink, 0.65);
      eyes(ctx, r, -r * 0.14, r * 0.08, r * 0.26, r * 0.06, ink);
      ctx.restore();
      break;
    }
    case 'mastermind': {
      dot(ctx, 0, 0, r * 0.82, p[2], 0.12);
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.12, r * 0.44), p[0], ink, 1.1);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 0.68, r * 0.68, r * 0.5, r * 0.08), p[2], ink, 1.05);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.2, r * 0.58, r * 0.12), p[2], ink, 1);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.34, -r * 0.32);
        c.lineTo(r * 0.34, -r * 0.32);
      }, p[1], 1.1);
      fillShape(ctx, r, (c) => {
        c.beginPath();
        star(c, -r * 0.12, -r * 0.46, r * 0.09, r * 0.04, 5, 0);
      }, p[1], ink, 0.45);
      fillShape(ctx, r, (c) => circle(c, r * 0.13, r * 0.06, r * 0.14), p[3], ink, 0.85);
      fillShape(ctx, r, (c) => circle(c, r * 0.13, r * 0.06, r * 0.055), ink, ink, 0.3);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.18, r * 0.08);
        c.lineTo(-r * 0.04, r * 0.1);
      }, ink, 0.8);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.1, r * 0.3);
        c.quadraticCurveTo(0, r * 0.4, r * 0.12, r * 0.3);
      }, ink, 0.6);
      dot(ctx, r * 0.13, r * 0.06, r * 0.25, p[3], 0.16);
      dot(ctx, -r * 0.34, r * 0.28, r * 0.06, p[1], 0.16);
      break;
    }
    default:
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), p[1], ink, 1);
      eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.05, r * 0.07, ink);
  }
}

/* ------------------------------------------------------------------ */
/* Run effects and public entry                                        */
/* ------------------------------------------------------------------ */

function runFade(runTime: number, duration: number, offset: number): { k: number; env: number } {
  const k = (((runTime / duration + offset) % 1) + 1) % 1;
  return { k, env: Math.sin(Math.PI * k) };
}

function drawRun(ctx: CanvasRenderingContext2D, form: string, p: Palette, r: number, runTime: number): void {
  const seed = (form.charCodeAt(0) + form.length) % 5;
  for (let i = 0; i < 2; i++) {
    const { k, env } = runFade(runTime, 0.95 + seed * 0.04, i * 0.5 + 0.06);
    const x = -r * (0.2 + 0.46 * k);
    const y = r * (0.18 + i * 0.2 - 0.28 * k);
    dot(ctx, x, y, r * (0.07 + i * 0.015), i === 0 ? p[2] : p[3], env * 0.18);
  }
  const ring = runFade(runTime, 1.25, 0.08);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(0.18, ring.env * 0.18));
  ctx.beginPath();
  ctx.arc(0, 0, r * (0.42 + 0.5 * ring.k), 0, TAU);
  ctx.strokeStyle = p[3];
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.stroke();
  ctx.restore();
}

export function drawWave5Character(
  ctx: CanvasRenderingContext2D,
  category: Wave5Category,
  form: string,
  p: Palette,
  ink: string,
  r: number,
  t: number,
  reduced: boolean,
  phase: number,
  options: Wave5DrawOptions = {},
): void {
  const time = reduced ? 0 : t;
  if (!reduced && typeof options.runTime === 'number') {
    drawRun(ctx, form, p, r, options.runTime);
  }
  ctx.save();
  const bob = reduced ? 0 : osc(time, 2.6, phase) * r * 0.04;
  const sway = reduced ? 0 : osc(time, 3.3, phase + 0.6) * r * 0.025;
  ctx.translate(0, bob);
  ctx.rotate(sway / Math.max(1, r));
  if (category === 'camping') drawCamping(ctx, form, p, ink, r, time, reduced, phase);
  else if (category === 'cinema') drawCinema(ctx, form, p, ink, r, time, reduced, phase);
  else if (category === 'ninja') drawNinja(ctx, form, p, ink, r, time, reduced, phase);
  else if (category === 'clinic') drawClinic(ctx, form, p, ink, r, time, reduced, phase);
  else drawDetective(ctx, form, p, ink, r, time, reduced, phase);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Seal reveal                                                         */
/* ------------------------------------------------------------------ */

const SEAL_ART: Readonly<Record<string, { category: Wave5Category; form: string; palette: readonly string[]; ink: string }>> = {
  camping_bigfoot_pal: { category: 'camping', form: 'bigfoot', palette: ['#FF7A1A', '#B85A12', '#F4E8D6', '#4A2C18'], ink: '#2E1808' },
  cinema_screen_king: { category: 'cinema', form: 'screenking', palette: ['#FFD24A', '#E6396B', '#FFF8EC', '#2B2433'], ink: '#3A0F1E' },
  ninja_grandmaster: { category: 'ninja', form: 'grandmaster', palette: ['#E6E1FF', '#7A5CFF', '#FFD24A', '#1B1638'], ink: '#120E2A' },
  clinic_miracle_cure: { category: 'clinic', form: 'cure', palette: ['#E6FFFB', '#4FD6C8', '#FFD24A', '#2A4A5A'], ink: '#0E3533' },
  detective_mastermind: { category: 'detective', form: 'mastermind', palette: ['#FFE08A', '#FFC107', '#7A5CFF', '#2A2438'], ink: '#2A2008' },
};

export function drawWave5SecretReveal(
  ctx: CanvasRenderingContext2D,
  skinId: string,
  radius: number,
  elapsed: number,
  reducedMotion: boolean,
): void {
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
  drawWave5Character(ctx, art.category, art.form, art.palette, art.ink, radius, t, reducedMotion, phase);
  ctx.restore();
}
