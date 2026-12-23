/**
 * CRATES WAVE 5 code-drawn art: DEEP SEA, BIG TOP, ROBOT LAB, PIRATE CREW,
 * FROST, DINO PARK, BLOOM, GHOSTS and SPELLBOOK.
 *
 * Every form is layered Canvas 2D: bold flat crate colours, ink outline, two
 * dot eyes and calm idle motion. Reduce Motion freezes the tile to one clean
 * frame and drops the run effects. No images, no shadowBlur, no additive
 * blends, and every soft glow stays at 20% alpha or less.
 */

type PathFn = (ctx: CanvasRenderingContext2D) => void;
type Palette = readonly string[];

const TAU = Math.PI * 2;
const WHITE = '#ffffff';

export type Wave5Category =
  | 'deep_sea'
  | 'big_top'
  | 'robot_lab'
  | 'pirate_crew'
  | 'frost'
  | 'dino_park'
  | 'bloom'
  | 'ghosts'
  | 'spellbook';

export const WAVE5_CATEGORIES: readonly Wave5Category[] = [
  'deep_sea',
  'big_top',
  'robot_lab',
  'pirate_crew',
  'frost',
  'dino_park',
  'bloom',
  'ghosts',
  'spellbook',
];

export const WAVE5_CRATE_IDS = WAVE5_CATEGORIES;
export const WAVE5_SECRET_SKIN_IDS: readonly string[] = ['spellbook_eclipse_owl'];

export interface Wave5DrawOptions {
  /** Run time in seconds. Defined during play; undefined on tiles and icons. */
  runTime?: number;
}

export function isWave5Category(category: string): category is Wave5Category {
  return (WAVE5_CATEGORIES as readonly string[]).includes(category);
}

export function isWave5SecretSkinId(skinId: string): boolean {
  return WAVE5_SECRET_SKIN_IDS.includes(skinId);
}

function stroke(ctx: CanvasRenderingContext2D, r: number, color: string, width = 1): void {
  ctx.lineWidth = Math.max(1.3, r * 0.085 * width);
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
  ctx.moveTo(x + Math.max(0.01, rad), y);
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

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, color: string, a = 1): void {
  ctx.save();
  if (a !== 1) ctx.globalAlpha = Math.max(0, Math.min(0.2, a));
  ctx.beginPath();
  circle(ctx, x, y, rad);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function eyes(ctx: CanvasRenderingContext2D, r: number, x1: number, x2: number, y: number, size: number, color: string, shine = WHITE): void {
  for (const x of [x1, x2]) {
    ctx.beginPath();
    ctx.ellipse(x, y, size, size * 1.12, 0, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - size * 0.28, y - size * 0.34, Math.max(0.8, size * 0.32), 0, TAU);
    ctx.fillStyle = shine;
    ctx.fill();
  }
  void r;
}

function smile(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, w: number, color: string): void {
  line(ctx, r, (c) => {
    c.moveTo(x - w, y);
    c.quadraticCurveTo(x, y + w * 0.72, x + w, y);
  }, color, 0.85);
}

/* ------------------------------------------------------------------ */
/* Run effects (behind the body, source-over, alpha 20% or lower)      */
/* ------------------------------------------------------------------ */

function drawRun(ctx: CanvasRenderingContext2D, p: Palette, r: number, runTime: number, secret: boolean, phase: number): void {
  const count = secret ? 5 : 3;
  for (let i = 0; i < count; i++) {
    const k = (((runTime * 0.45 + i / count + phase * 0.12) % 1) + 1) % 1;
    const a = phase + i * (TAU / count) + runTime * 0.35;
    const orbit = r * (1.12 + 0.22 * k);
    const x = Math.cos(a) * orbit;
    const y = Math.sin(a) * orbit * 0.72 - r * (0.1 + k * 0.28);
    dot(ctx, x, y, r * (0.09 - 0.03 * k), i % 2 === 0 ? p[2] : p[0], 0.16);
  }
  if (secret) {
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = p[2];
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.02 + 0.18 * Math.sin(runTime * 1.4)), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* DEEP SEA                                                            */
/* ------------------------------------------------------------------ */

function drawDeepSea(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'bubblehelm') {
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.66), main, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.24, r * 0.6), light, ink, 1);
    line(ctx, r, (c) => { c.moveTo(-r * 0.46, -r * 0.18); c.quadraticCurveTo(0, -r * 0.68, r * 0.46, -r * 0.18); }, main, 1.3);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.3, r * 0.54, r * 0.6, r * 0.2, r * 0.1), accent, ink, 0.8);
    eyes(ctx, r, -r * 0.24, r * 0.24, r * 0.1, r * 0.12, ink);
    smile(ctx, r, 0, r * 0.3, r * 0.16, ink);
    dot(ctx, r * 0.56, -r * 0.62, r * 0.09, accent);
    dot(ctx, r * 0.78, -r * 0.38, r * 0.06, light);
  } else if (form === 'kelpcape') {
    const sway = reduced ? 0 : Math.sin(phase) * r * 0.03;
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.34, -r * 0.45);
      c.quadraticCurveTo(-r * 0.95, r * 0.2, -r * 0.72, r * 0.88);
      c.quadraticCurveTo(-r * 0.32, r * 0.62 + sway, 0, r * 0.9);
      c.quadraticCurveTo(r * 0.32, r * 0.62 - sway, r * 0.72, r * 0.88);
      c.quadraticCurveTo(r * 0.95, r * 0.2, r * 0.34, -r * 0.45);
      c.closePath();
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.48, r * 0.46), light, ink, 1);
    line(ctx, r, (c) => { c.moveTo(-r * 0.18, r * 0.12); c.quadraticCurveTo(-r * 0.38, r * 0.48, -r * 0.2, r * 0.72); }, accent, 1.2);
    line(ctx, r, (c) => { c.moveTo(r * 0.2, r * 0.1); c.quadraticCurveTo(r * 0.4, r * 0.42, r * 0.24, r * 0.7); }, accent, 1.2);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.52, r * 0.09, ink);
    smile(ctx, r, 0, -r * 0.36, r * 0.12, ink);
    dot(ctx, -r * 0.42, r * 0.34, r * 0.07, light, 0.2);
  } else if (form === 'clamshell') {
    fillShape(ctx, r, (c) => {
      c.moveTo(0, r * 0.62);
      c.quadraticCurveTo(-r * 0.98, r * 0.4, -r * 0.94, -r * 0.14);
      c.quadraticCurveTo(-r * 0.5, -r * 0.72, 0, -r * 0.2);
      c.quadraticCurveTo(r * 0.5, -r * 0.72, r * 0.94, -r * 0.14);
      c.quadraticCurveTo(r * 0.98, r * 0.4, 0, r * 0.62);
      c.closePath();
    }, main, ink, 1.15);
    for (let i = -2; i <= 2; i++) {
      line(ctx, r, (c) => { c.moveTo(0, r * 0.56); c.lineTo(i * r * 0.28, -r * 0.4); }, ink, 0.5);
    }
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.12, r * 0.3), light, ink, 0.9);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.64, r * 0.74, r * 0.18), accent, ink, 0.85);
    eyes(ctx, r, -r * 0.1, r * 0.1, r * 0.1, r * 0.06, ink);
  } else if (form === 'seahorse') {
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.16, -r * 0.82);
      c.quadraticCurveTo(r * 0.52, -r * 0.62, r * 0.36, -r * 0.22);
      c.quadraticCurveTo(r * 0.18, r * 0.18, r * 0.42, r * 0.52);
      c.quadraticCurveTo(r * 0.62, r * 0.86, r * 0.18, r * 0.84);
      c.quadraticCurveTo(-r * 0.1, r * 0.82, r * 0.04, r * 0.54);
      c.quadraticCurveTo(-r * 0.42, r * 0.2, -r * 0.28, -r * 0.3);
      c.quadraticCurveTo(-r * 0.2, -r * 0.7, r * 0.16, -r * 0.82);
      c.closePath();
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.34, -r * 0.58], [-r * 0.8, -r * 0.46], [-r * 0.36, -r * 0.3]]), accent, ink, 0.8);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.2, -r * 0.72], [-r * 0.34, -r * 1.06], [0, -r * 0.8]]), accent, ink, 0.75);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.62, r * 0.08, r * 0.22, r * 0.3, -0.4), accent, ink, 0.75);
    eyes(ctx, r, -r * 0.04, r * 0.16, -r * 0.5, r * 0.09, ink);
    dot(ctx, -r * 0.02, r * 0.26, r * 0.07, light);
    dot(ctx, r * 0.1, r * 0.42, r * 0.05, light);
  } else if (form === 'pearldot') {
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.78), light, ink, 1.15);
    line(ctx, r, (c) => { c.arc(0, 0, r * 0.92, 0, TAU); }, accent, 1.15);
    line(ctx, r, (c) => { c.arc(-r * 0.12, -r * 0.12, r * 0.5, Math.PI * 0.9, Math.PI * 1.5); }, WHITE, 1.2);
    eyes(ctx, r, -r * 0.24, r * 0.24, -r * 0.04, r * 0.12, ink);
    smile(ctx, r, 0, r * 0.24, r * 0.14, ink);
    dot(ctx, r * 0.56, -r * 0.56, r * 0.08, accent);
    fillShape(ctx, r, (c) => circle(c, -r * 0.56, r * 0.38, r * 0.12), main, ink, 0.65);
    dot(ctx, r * 0.5, r * 0.44, r * 0.07, main);
  } else if (form === 'anglerlamp') {
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.86, r * 0.62), main, ink, 1.15);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.66, r * 0.12], [r * 1.02, -r * 0.24], [r * 0.94, r * 0.44]]), accent, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(-r * 0.2, -r * 0.44); c.quadraticCurveTo(-r * 0.46, -r * 0.94, -r * 0.8, -r * 0.72); }, ink, 1.25);
    fillShape(ctx, r, (c) => circle(c, -r * 0.84, -r * 0.68, r * 0.19), light, ink, 0.85);
    dot(ctx, -r * 0.84, -r * 0.68, r * 0.26, accent, 0.2);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.78, r * 0.2], [-r * 0.98, r * 0.34], [-r * 0.74, r * 0.4]]), ink, ink, 0.4);
    eyes(ctx, r, -r * 0.28, r * 0.14, r * 0.02, r * 0.12, ink);
    smile(ctx, r, -r * 0.06, r * 0.28, r * 0.18, ink);
  } else if (form === 'pincerpair') {
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => {
        c.moveTo(side * r * 0.18, r * 0.34);
        c.quadraticCurveTo(side * r * 0.86, r * 0.48, side * r * 0.92, r * 0.02);
        c.quadraticCurveTo(side * r * 0.96, -r * 0.44, side * r * 0.62, -r * 0.52);
        c.quadraticCurveTo(side * r * 0.5, -r * 0.12, side * r * 0.54, r * 0.12);
        c.quadraticCurveTo(side * r * 0.38, r * 0.18, side * r * 0.18, r * 0.12);
        c.closePath();
      }, main, ink, 1.05);
      fillShape(ctx, r, (c) => poly(c, [[side * r * 0.66, -r * 0.42], [side * r * 0.88, -r * 0.12], [side * r * 0.58, -r * 0.02]]), accent, ink, 0.7);
    }
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.28, r * 0.54), light, ink, 1);
    eyes(ctx, r, -r * 0.18, r * 0.18, r * 0.2, r * 0.1, ink);
    smile(ctx, r, 0, r * 0.4, r * 0.12, ink);
  } else if (form === 'coralcrest') {
    for (let i = -2; i <= 2; i++) {
      line(ctx, r, (c) => {
        c.moveTo(i * r * 0.16, -r * 0.44);
        c.quadraticCurveTo(i * r * 0.28, -r * 1.02, i * r * 0.48, -r * 0.92);
      }, ink, 2.1);
      line(ctx, r, (c) => {
        c.moveTo(i * r * 0.16, -r * 0.44);
        c.quadraticCurveTo(i * r * 0.28, -r * 1.02, i * r * 0.48, -r * 0.92);
      }, i % 2 === 0 ? accent : main, 1.15);
    }
    for (let i = -1; i <= 1; i++) {
      line(ctx, r, (c) => { c.moveTo(i * r * 0.22, -r * 0.74); c.lineTo(i * r * 0.44, -r * 0.72); }, accent, 1.2);
    }
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.18, r * 0.66, r * 0.7), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.36, r * 0.4, r * 0.34), light, ink, 0.7);
    eyes(ctx, r, -r * 0.24, r * 0.24, r * 0.1, r * 0.11, ink);
    smile(ctx, r, 0, r * 0.32, r * 0.16, ink);
  } else if (form === 'reefwarden') {
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.88);
      c.quadraticCurveTo(r * 0.86, -r * 0.62, r * 0.72, r * 0.2);
      c.quadraticCurveTo(r * 0.48, r * 0.82, 0, r * 0.94);
      c.quadraticCurveTo(-r * 0.48, r * 0.82, -r * 0.72, r * 0.2);
      c.quadraticCurveTo(-r * 0.86, -r * 0.62, 0, -r * 0.88);
      c.closePath();
    }, accent, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(-r * 0.5, r * 0.18); c.quadraticCurveTo(-r * 0.22, -r * 0.1, 0, r * 0.1); c.quadraticCurveTo(r * 0.22, r * 0.3, r * 0.5, r * 0); }, main, 1.25);
    line(ctx, r, (c) => { c.moveTo(-r * 0.46, r * 0.44); c.quadraticCurveTo(-r * 0.16, r * 0.16, r * 0.06, r * 0.36); c.quadraticCurveTo(r * 0.28, r * 0.54, r * 0.48, r * 0.28); }, light, 1.1);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.26, -r * 0.72], [0, -r * 1.04], [r * 0.26, -r * 0.72]]), light, ink, 0.8);
    eyes(ctx, r, -r * 0.22, r * 0.22, -r * 0.2, r * 0.11, ink);
    smile(ctx, r, 0, r * 0.04, r * 0.16, ink);
    dot(ctx, -r * 0.54, r * 0.1, r * 0.06, light);
  } else {
    // deepwhale
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.98, r * 0.08);
      c.quadraticCurveTo(-r * 0.76, -r * 0.62, r * 0.1, -r * 0.54);
      c.quadraticCurveTo(r * 0.92, -r * 0.44, r * 0.82, r * 0.22);
      c.quadraticCurveTo(r * 0.52, r * 0.68, -r * 0.14, r * 0.62);
      c.quadraticCurveTo(-r * 0.76, r * 0.58, -r * 0.98, r * 0.08);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.82, r * 0.22);
      c.quadraticCurveTo(-r * 0.18, r * 0.8, r * 0.6, r * 0.34);
      c.quadraticCurveTo(r * 0.06, r * 0.46, -r * 0.4, r * 0.3);
      c.closePath();
    }, light, ink, 0.75);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.1, r * 0.46, r * 0.32, r * 0.15, 0.4), accent, ink, 0.85);
    line(ctx, r, (c) => { c.moveTo(-r * 0.28, -r * 0.5); c.quadraticCurveTo(-r * 0.34, -r * 0.92, -r * 0.52, -r * 0.86); }, accent, 1.2);
    line(ctx, r, (c) => { c.moveTo(-r * 0.28, -r * 0.5); c.quadraticCurveTo(-r * 0.1, -r * 0.94, r * 0.06, -r * 0.86); }, light, 1.1);
    eyes(ctx, r, -r * 0.6, -r * 0.34, -r * 0.04, r * 0.1, ink);
    smile(ctx, r, -r * 0.46, r * 0.24, r * 0.2, ink);
    dot(ctx, -r * 0.2, -r * 0.74, r * 0.07, accent);
  }
}

/* ------------------------------------------------------------------ */
/* BIG TOP                                                             */
/* ------------------------------------------------------------------ */

function drawBigTop(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'clownnose') {
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.74), light, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, r * 0.06, -r * 0.04, r * 0.3), main, ink, 0.95);
    fillShape(ctx, r, (c) => circle(c, -r * 0.56, r * 0.2, r * 0.18), accent, ink, 0.7);
    fillShape(ctx, r, (c) => circle(c, r * 0.56, r * 0.2, r * 0.18), accent, ink, 0.7);
    eyes(ctx, r, -r * 0.24, r * 0.24, -r * 0.26, r * 0.12, ink);
    smile(ctx, r, 0, r * 0.38, r * 0.28, ink);
    for (let i = -1; i <= 1; i++) dot(ctx, i * r * 0.3, -r * 0.68, r * 0.08, accent);
  } else if (form === 'tallhat') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.96, r * 1.0, r * 1.28, r * 0.12), main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.62, -r * 0.34, r * 1.24, r * 0.22, r * 0.08), accent, ink, 0.9);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.72, r * 0.86, r * 1.44, r * 0.22, r * 0.11), main, ink, 0.95);
    eyes(ctx, r, -r * 0.22, r * 0.22, -r * 0.02, r * 0.1, ink);
    smile(ctx, r, 0, r * 0.6, r * 0.2, ink);
    dot(ctx, 0, r * 0.38, r * 0.1, accent);
  } else if (form === 'jugglingball') {
    const balls: [number, number, string][] = [[-r * 0.62, r * 0.3, main], [0, -r * 0.42, accent], [r * 0.62, r * 0.3, light]];
    for (const [x, y, col] of balls) {
      fillShape(ctx, r, (c) => circle(c, x, y, r * 0.34), col, ink, 1);
      eyes(ctx, r, x - r * 0.11, x + r * 0.11, y + r * 0.02, r * 0.055, ink);
    }
    line(ctx, r, (c) => { c.moveTo(-r * 0.62, r * 0.3); c.quadraticCurveTo(0, r * 0.9, r * 0.62, r * 0.3); }, ink, 0.8);
    line(ctx, r, (c) => { c.moveTo(-r * 0.62, r * 0.3); c.quadraticCurveTo(0, -r * 1.02, r * 0.62, r * 0.3); }, main, 0.75);
    void phase;
  } else if (form === 'trapezebar') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.72, -r * 0.16, r * 1.44, r * 0.38, r * 0.16), main, ink, 1.1);
    line(ctx, r, (c) => { c.moveTo(-r * 0.56, -r * 0.18); c.lineTo(-r * 0.4, -r * 0.98); }, ink, 1.3);
    line(ctx, r, (c) => { c.moveTo(r * 0.56, -r * 0.18); c.lineTo(r * 0.4, -r * 0.98); }, ink, 1.3);
    eyes(ctx, r, -r * 0.28, r * 0.28, r * 0.02, r * 0.11, ink);
    smile(ctx, r, 0, r * 0.54, r * 0.18, accent);
    dot(ctx, 0, r * 0.72, r * 0.08, accent);
    fillShape(ctx, r, (c) => circle(c, -r * 0.72, r * 0.02, r * 0.15), accent, ink, 0.75);
    fillShape(ctx, r, (c) => circle(c, r * 0.72, r * 0.02, r * 0.15), accent, ink, 0.75);
  } else if (form === 'popcornbox') {
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.56, -r * 0.2], [r * 0.56, -r * 0.2], [r * 0.42, r * 0.86], [-r * 0.42, r * 0.86]]), main, ink, 1.15);
    for (let i = -1; i <= 1; i++) {
      fillShape(ctx, r, (c) => poly(c, [[i * r * 0.3 - r * 0.08, -r * 0.18], [i * r * 0.3 + r * 0.08, -r * 0.18], [i * r * 0.24 + r * 0.06, r * 0.84], [i * r * 0.24 - r * 0.06, r * 0.84]]), light, ink, 0.45);
    }
    for (const [x, y, s] of [[-0.38, -0.48, 0.24], [0, -0.58, 0.28], [0.4, -0.46, 0.24], [-0.16, -0.36, 0.2], [0.22, -0.34, 0.2]]) {
      fillShape(ctx, r, (c) => circle(c, x * r, y * r, s * r), accent, ink, 0.8);
    }
    eyes(ctx, r, -r * 0.22, r * 0.22, r * 0.24, r * 0.1, ink);
    smile(ctx, r, 0, r * 0.48, r * 0.16, ink);
  } else if (form === 'stiltboot') {
    line(ctx, r, (c) => { c.moveTo(0, r * 0.32); c.lineTo(0, r * 1.08); }, ink, 1.9);
    line(ctx, r, (c) => { c.moveTo(-r * 0.18, r * 0.92); c.lineTo(r * 0.18, r * 0.92); }, accent, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.3, -r * 0.62);
      c.lineTo(r * 0.26, -r * 0.62);
      c.lineTo(r * 0.26, r * 0.26);
      c.quadraticCurveTo(r * 0.7, r * 0.24, r * 0.68, r * 0.5);
      c.lineTo(-r * 0.3, r * 0.5);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.38, -r * 0.84, r * 0.7, r * 0.26, r * 0.12), light, ink, 0.9);
    for (let i = -1; i <= 1; i++) dot(ctx, i * r * 0.18, -r * 0.82, r * 0.07, accent);
    eyes(ctx, r, -r * 0.06, r * 0.2, -r * 0.28, r * 0.09, ink);
    smile(ctx, r, r * 0.08, -r * 0.08, r * 0.12, ink);
  } else if (form === 'lionhoop') {
    line(ctx, r, (c) => { c.arc(0, 0, r * 0.66, 0, TAU); }, ink, 2.6);
    line(ctx, r, (c) => { c.arc(0, 0, r * 0.66, 0, TAU); }, main, 1.5);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      fillShape(ctx, r, (c) => circle(c, Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.24), i % 2 === 0 ? accent : main, ink, 0.7);
    }
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.42), light, ink, 0.9);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.06, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.12, r * 0.12, ink);
  } else if (form === 'ferrisdot') {
    line(ctx, r, (c) => { c.arc(0, 0, r * 0.68, 0, TAU); }, ink, 1.8);
    line(ctx, r, (c) => { c.arc(0, 0, r * 0.68, 0, TAU); }, main, 1.05);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      line(ctx, r, (c) => { c.moveTo(0, 0); c.lineTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68); }, ink, 0.65);
      dot(ctx, Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68, r * 0.12, i % 2 === 0 ? accent : light);
    }
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.34), light, ink, 0.9);
    eyes(ctx, r, -r * 0.13, r * 0.13, -r * 0.04, r * 0.075, ink);
    line(ctx, r, (c) => { c.moveTo(-r * 0.42, r * 0.98); c.lineTo(0, r * 0.68); c.lineTo(r * 0.42, r * 0.98); }, ink, 1);
    void reduced;
  } else if (form === 'ringmaster') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.62, r * 0.18);
      c.quadraticCurveTo(-r * 0.42, r * 0.9, 0, r * 0.96);
      c.quadraticCurveTo(r * 0.42, r * 0.9, r * 0.62, r * 0.18);
      c.closePath();
    }, accent, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.28, r * 0.46), light, ink, 1);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.7, -r * 0.56], [-r * 0.34, -r * 0.98], [0, -r * 0.74], [r * 0.34, -r * 0.98], [r * 0.7, -r * 0.56]]), main, ink, 1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.6, r * 1.12, r * 0.16, r * 0.08), accent, ink, 0.65);
    eyes(ctx, r, -r * 0.18, r * 0.18, -r * 0.26, r * 0.09, ink);
    smile(ctx, r, 0, -r * 0.06, r * 0.14, ink);
    line(ctx, r, (c) => { c.moveTo(r * 0.64, r * 0.26); c.lineTo(r * 0.84, r * 0.86); }, ink, 1.5);
    dot(ctx, r * 0.86, r * 0.9, r * 0.11, main);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.16, r * 0.34], [0, r * 0.54], [r * 0.16, r * 0.34]]), main, ink, 0.65);
  } else {
    // stripedtent
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.78], [r * 0.92, r * 0.74], [-r * 0.92, r * 0.74]]), main, ink, 1.15);
    for (let i = -1; i <= 1; i++) {
      fillShape(ctx, r, (c) => poly(c, [[i * r * 0.34 - r * 0.1, -r * 0.44 + Math.abs(i) * r * 0.18], [i * r * 0.34 + r * 0.1, -r * 0.44 + Math.abs(i) * r * 0.18], [i * r * 0.5 + r * 0.16, r * 0.7], [i * r * 0.5 - r * 0.16, r * 0.7]]), light, ink, 0.55);
    }
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.26, r * 0.74], [0, r * 0.34], [r * 0.26, r * 0.74]]), accent, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.78); c.lineTo(0, -r * 1.04); }, ink, 1.1);
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 1.04], [r * 0.36, -r * 0.94], [0, -r * 0.82]]), accent, ink, 0.65);
    eyes(ctx, r, -r * 0.18, r * 0.18, -r * 0.2, r * 0.085, ink);
    smile(ctx, r, 0, -r * 0.04, r * 0.12, ink);
    void phase;
  }
}

/* ------------------------------------------------------------------ */
/* ROBOT LAB                                                           */
/* ------------------------------------------------------------------ */

function drawRobotLab(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'bolthead') {
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.4, -r * 0.86], [r * 0.4, -r * 0.86], [r * 0.78, -r * 0.28], [r * 0.72, r * 0.42], [r * 0.22, r * 0.82], [-r * 0.4, r * 0.64], [-r * 0.78, r * 0.14], [-r * 0.74, -r * 0.44]]), main, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.22, r * 0.26), accent, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(-r * 0.14, -r * 0.22); c.lineTo(r * 0.14, -r * 0.22); c.moveTo(0, -r * 0.38); c.lineTo(0, -r * 0.06); }, ink, 1);
    eyes(ctx, r, -r * 0.3, r * 0.3, r * 0.26, r * 0.11, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.26, r * 0.52, r * 0.52, r * 0.16, r * 0.08), light, ink, 0.7);
  } else if (form === 'geareye') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      fillShape(ctx, r, (c) => rrect(c, Math.cos(a) * r * 0.72 - r * 0.13, Math.sin(a) * r * 0.72 - r * 0.13, r * 0.26, r * 0.26, r * 0.05), main, ink, 0.7);
    }
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.72), main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), light, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.24), ink, ink, 0.4);
    dot(ctx, -r * 0.1, -r * 0.1, r * 0.08, accent);
    smile(ctx, r, 0, r * 0.36, r * 0.14, ink);
  } else if (form === 'antennabot') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.28, -r * 0.52); c.lineTo(-r * 0.48, -r * 1.02); }, ink, 1.25);
    line(ctx, r, (c) => { c.moveTo(r * 0.28, -r * 0.52); c.lineTo(r * 0.48, -r * 1.02); }, ink, 1.25);
    fillShape(ctx, r, (c) => circle(c, -r * 0.48, -r * 1.04, r * 0.14), accent, ink, 0.75);
    fillShape(ctx, r, (c) => circle(c, r * 0.48, -r * 1.04, r * 0.14), accent, ink, 0.75);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.72, r * 0.42);
      c.quadraticCurveTo(-r * 0.72, -r * 0.52, 0, -r * 0.68);
      c.quadraticCurveTo(r * 0.72, -r * 0.52, r * 0.72, r * 0.42);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.54, r * 0.36, r * 1.08, r * 0.32, r * 0.12), light, ink, 0.9);
    eyes(ctx, r, -r * 0.24, r * 0.24, 0, r * 0.12, ink);
    smile(ctx, r, 0, r * 0.28, r * 0.16, ink);
  } else if (form === 'tinarm') {
    fillShape(ctx, r, (c) => circle(c, -r * 0.34, -r * 0.44, r * 0.34), main, ink, 1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.1, -r * 0.42, r * 0.8, r * 0.34, r * 0.14), light, ink, 0.95);
    fillShape(ctx, r, (c) => circle(c, r * 0.68, -r * 0.24, r * 0.26), accent, ink, 0.85);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.06, r * 0.12, r * 0.34, r * 0.78, r * 0.14), light, ink, 0.95);
    fillShape(ctx, r, (c) => circle(c, r * 0.1, r * 0.88, r * 0.24), accent, ink, 0.8);
    dot(ctx, -r * 0.44, -r * 0.52, r * 0.08, light);
    eyes(ctx, r, -r * 0.46, -r * 0.24, -r * 0.42, r * 0.075, ink);
    void phase;
  } else if (form === 'springleg') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.36, -r * 0.86, r * 0.72, r * 0.62, r * 0.2), main, ink, 1.05);
    for (let i = 0; i < 4; i++) {
      const y = -r * 0.16 + i * r * 0.22;
      line(ctx, r, (c) => { c.moveTo(-r * 0.38, y); c.quadraticCurveTo(r * 0.4, y + r * 0.06, -r * 0.38, y + r * 0.14); }, ink, 1.8);
      line(ctx, r, (c) => { c.moveTo(-r * 0.38, y); c.quadraticCurveTo(r * 0.4, y + r * 0.06, -r * 0.38, y + r * 0.14); }, accent, 0.95);
    }
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.84, r * 1.0, r * 0.24, r * 0.12), light, ink, 0.95);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.52, r * 0.09, ink);
    smile(ctx, r, 0, -r * 0.36, r * 0.12, ink);
  } else if (form === 'circuitcat') {
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.68, -r * 0.42], [-r * 0.56, -r * 0.96], [-r * 0.18, -r * 0.64]]), main, ink, 1);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.68, -r * 0.42], [r * 0.56, -r * 0.96], [r * 0.18, -r * 0.64]]), main, ink, 1);
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.74, r * 0.66), main, ink, 1.1);
    line(ctx, r, (c) => { c.moveTo(-r * 0.54, r * 0.2); c.lineTo(-r * 0.26, r * 0.2); c.lineTo(-r * 0.1, r * 0.44); }, accent, 1.1);
    line(ctx, r, (c) => { c.moveTo(r * 0.54, r * 0.2); c.lineTo(r * 0.26, r * 0.2); c.lineTo(r * 0.1, r * 0.44); }, accent, 1.1);
    dot(ctx, -r * 0.54, r * 0.2, r * 0.07, light);
    dot(ctx, r * 0.54, r * 0.2, r * 0.07, light);
    eyes(ctx, r, -r * 0.24, r * 0.24, -r * 0.1, r * 0.11, ink);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.14], [r * 0.08, r * 0.14], [0, r * 0.26]]), accent, ink, 0.5);
  } else if (form === 'batterypack') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.52, -r * 0.86, r * 1.04, r * 1.56, r * 0.16), main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.22, -r * 1.04, r * 0.44, r * 0.22, r * 0.06), accent, ink, 0.85);
    line(ctx, r, (c) => { c.moveTo(-r * 0.18, -r * 0.48); c.lineTo(r * 0.18, -r * 0.48); c.moveTo(0, -r * 0.66); c.lineTo(0, -r * 0.3); }, light, 1.8);
    for (let i = 0; i < 3; i++) {
      fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 0.06 + i * r * 0.24, r * 0.68, r * 0.14, r * 0.04), i === 0 ? accent : light, ink, 0.55);
    }
    eyes(ctx, r, -r * 0.18, r * 0.18, r * 0.54, r * 0.085, ink);
  } else if (form === 'wrenchpal') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.3, -r * 0.92);
      c.quadraticCurveTo(-r * 0.72, -r * 0.56, -r * 0.34, -r * 0.18);
      c.lineTo(-r * 0.06, -r * 0.18);
      c.lineTo(-r * 0.06, r * 0.92);
      c.lineTo(r * 0.3, r * 0.92);
      c.lineTo(r * 0.3, -r * 0.18);
      c.quadraticCurveTo(r * 0.72, -r * 0.56, r * 0.3, -r * 0.92);
      c.quadraticCurveTo(0, -r * 0.56, -r * 0.3, -r * 0.92);
      c.closePath();
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.54, r * 0.34), light, ink, 0.85);
    eyes(ctx, r, -r * 0.14, r * 0.14, r * 0.5, r * 0.075, ink);
    line(ctx, r, (c) => { c.moveTo(-r * 0.1, -r * 0.42); c.lineTo(r * 0.1, -r * 0.42); }, accent, 1.4);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.42, r * 0.13), ink, ink, 0.45);
    dot(ctx, -r * 0.1, r * 0.78, r * 0.06, accent);
    dot(ctx, r * 0.44, -r * 0.58, r * 0.06, light);
  } else if (form === 'labkeeper') {
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.46, r * 0.54, r * 0.48), light, ink, 1.05);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.34, r * 0.58), main, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(-r * 0.22, r * 0.2); c.lineTo(-r * 0.4, r * 0.62); c.lineTo(-r * 0.2, r * 0.72); }, accent, 1.3);
    fillShape(ctx, r, (c) => circle(c, -r * 0.42, r * 0.78, r * 0.16), accent, ink, 0.75);
    line(ctx, r, (c) => { c.moveTo(r * 0.34, r * 0.12); c.lineTo(r * 0.66, r * 0.66); }, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, r * 0.7, r * 0.74, r * 0.17), accent, ink, 0.75);
    eyes(ctx, r, -r * 0.22, r * 0.22, -r * 0.38, r * 0.11, ink);
    smile(ctx, r, 0, -r * 0.16, r * 0.14, ink);
  } else if (form === 'megamech') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.98, -r * 0.46, r * 0.62, r * 0.72, r * 0.16), light, ink, 1);
    fillShape(ctx, r, (c) => rrect(c, r * 0.36, -r * 0.46, r * 0.62, r * 0.72, r * 0.16), light, ink, 1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.52, r * 1.12, r * 1.04, r * 0.18), main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.38, -r * 0.86, r * 0.76, r * 0.36, r * 0.12), light, ink, 1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.24, -r * 0.8, r * 0.48, r * 0.2, r * 0.08), accent, ink, 0.85);
    eyes(ctx, r, -r * 0.34, r * 0.34, r * 0.12, r * 0.11, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.3, r * 0.42, r * 0.6, r * 0.16, r * 0.06), accent, ink, 0.7);
    void phase;
  }
  void reduced;
}

/* ------------------------------------------------------------------ */
/* PIRATE CREW                                                         */
/* ------------------------------------------------------------------ */

function drawPirateCrew(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'eyepatch') {
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.74), light, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(-r * 0.72, -r * 0.2); c.lineTo(r * 0.68, -r * 0.38); }, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, -r * 0.26, -r * 0.08, r * 0.26), main, ink, 0.9);
    dot(ctx, -r * 0.32, -r * 0.14, r * 0.07, light);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.28, -r * 0.08, r * 0.14, r * 0.16), ink, ink, 0.3);
    dot(ctx, r * 0.24, -r * 0.12, r * 0.04, light);
    smile(ctx, r, 0.06 * r, r * 0.34, r * 0.22, ink);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.5, -r * 0.62], [0, -r * 0.88], [r * 0.5, -r * 0.62]]), accent, ink, 0.8);
  } else if (form === 'pegleg') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.26, -r * 0.76, r * 0.52, r * 0.94, r * 0.16), main, ink, 1.1);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.32, r * 0.14], [r * 0.32, r * 0.14], [r * 0.16, r * 0.98], [-r * 0.16, r * 0.98]]), main, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.38, -r * 0.26, r * 0.76, r * 0.2, r * 0.08), accent, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.84, r * 0.26), light, ink, 0.9);
    eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.34, r * 0.075, ink);
    smile(ctx, r, 0, -r * 0.18, r * 0.1, ink);
    dot(ctx, 0, -r * 0.04, r * 0.06, accent);
  } else if (form === 'parrotpet') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.7, r * 0.74); c.lineTo(r * 0.7, r * 0.74); }, ink, 1.2);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.14, r * 0.52, r * 0.68), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.3, r * 0.2, r * 0.2, r * 0.42, 0.25), accent, ink, 0.85);
    fillShape(ctx, r, (c) => circle(c, r * 0.08, -r * 0.48, r * 0.38), main, ink, 1);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.36, -r * 0.5], [r * 0.78, -r * 0.36], [r * 0.38, -r * 0.24]]), accent, ink, 0.85);
    eyes(ctx, r, -r * 0.04, r * 0.22, -r * 0.56, r * 0.085, ink);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.24, r * 0.72], [0, r * 0.5], [r * 0.24, r * 0.72]]), accent, ink, 0.75);
    void reduced;
    void phase;
  } else if (form === 'longscope') {
    ctx.save();
    ctx.rotate(-0.3);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.86, -r * 0.26, r * 1.72, r * 0.52, r * 0.16), main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.72, -r * 0.34, r * 0.2, r * 0.68, r * 0.06), accent, ink, 0.7);
    fillShape(ctx, r, (c) => rrect(c, r * 0.5, -r * 0.34, r * 0.2, r * 0.68, r * 0.06), accent, ink, 0.7);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.88, 0, r * 0.14, r * 0.28), light, ink, 0.85);
    eyes(ctx, r, -r * 0.06, r * 0.24, -r * 0.04, r * 0.085, ink);
    ctx.restore();
  } else if (form === 'skullflag') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.56, -r * 0.96); c.lineTo(-r * 0.56, r * 0.96); }, ink, 1.5);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.54, -r * 0.86);
      c.quadraticCurveTo(r * 0.1, -r * 1.04, r * 0.84, -r * 0.78);
      c.quadraticCurveTo(r * 0.6, -r * 0.4, r * 0.82, r * 0.06);
      c.quadraticCurveTo(r * 0.1, -r * 0.1, -r * 0.54, r * 0.1);
      c.closePath();
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, r * 0.16, -r * 0.42, r * 0.28), light, ink, 0.85);
    fillShape(ctx, r, (c) => rrect(c, r * 0.02, -r * 0.28, r * 0.28, r * 0.18, r * 0.05), light, ink, 0.65);
    dot(ctx, r * 0.06, -r * 0.46, r * 0.065, ink);
    dot(ctx, r * 0.28, -r * 0.46, r * 0.065, ink);
    line(ctx, r, (c) => { c.moveTo(r * 0.02, -r * 0.84); c.lineTo(r * 0.3, -r * 0.78); }, accent, 1.2);
  } else if (form === 'anchorarm') {
    line(ctx, r, (c) => { c.arc(0, -r * 0.78, r * 0.2, 0, TAU); }, ink, 1.6);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.58); c.lineTo(0, r * 0.72); }, ink, 2.1);
    line(ctx, r, (c) => { c.moveTo(-r * 0.62, r * 0.2); c.quadraticCurveTo(-r * 0.56, r * 0.8, 0, r * 0.78); c.quadraticCurveTo(r * 0.56, r * 0.8, r * 0.62, r * 0.2); }, ink, 2);
    line(ctx, r, (c) => { c.moveTo(-r * 0.62, r * 0.2); c.quadraticCurveTo(-r * 0.56, r * 0.8, 0, r * 0.78); c.quadraticCurveTo(r * 0.56, r * 0.8, r * 0.62, r * 0.2); }, main, 1.1);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.62, r * 0.18], [-r * 0.86, r * 0.02], [-r * 0.48, r * 0.02]]), accent, ink, 0.75);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.62, r * 0.18], [r * 0.86, r * 0.02], [r * 0.48, r * 0.02]]), accent, ink, 0.75);
    line(ctx, r, (c) => { c.moveTo(-r * 0.3, -r * 0.16); c.lineTo(r * 0.3, -r * 0.16); }, accent, 1.3);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.02, r * 0.3), light, ink, 0.85);
    eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.04, r * 0.065, ink);
  } else if (form === 'shipwheel') {
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.7), main, ink, 1.15);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      line(ctx, r, (c) => { c.moveTo(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42); c.lineTo(Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94); }, ink, 1.6);
    }
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.34), accent, ink, 0.9);
    eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.02, r * 0.07, ink);
    dot(ctx, 0, r * 0.16, r * 0.05, light);
  } else if (form === 'cannonball') {
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.16, r * 0.68), main, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(r * 0.34, -r * 0.42); c.quadraticCurveTo(r * 0.6, -r * 0.86, r * 0.4, -r * 1.04); }, ink, 1.3);
    dot(ctx, r * 0.4, -r * 1.04, r * 0.14, accent);
    dot(ctx, -r * 0.22, -r * 0.08, r * 0.13, light, 0.2);
    line(ctx, r, (c) => { c.moveTo(-r * 0.44, r * 0.12); c.quadraticCurveTo(-r * 0.58, r * 0.26, -r * 0.48, r * 0.42); }, light, 1.1);
    eyes(ctx, r, -r * 0.22, r * 0.22, r * 0.04, r * 0.13, light);
    smile(ctx, r, 0, r * 0.34, r * 0.14, light);
    dot(ctx, r * 0.42, -r * 0.44, r * 0.07, accent);
  } else if (form === 'seacaptain') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.64, r * 0.14);
      c.quadraticCurveTo(-r * 0.5, r * 0.92, 0, r * 0.96);
      c.quadraticCurveTo(r * 0.5, r * 0.92, r * 0.64, r * 0.14);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.26, r * 0.44), light, ink, 1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.82, -r * 0.48);
      c.quadraticCurveTo(-r * 0.5, -r * 0.9, 0, -r * 0.82);
      c.quadraticCurveTo(r * 0.5, -r * 0.9, r * 0.82, -r * 0.48);
      c.quadraticCurveTo(0, -r * 0.26, -r * 0.82, -r * 0.48);
      c.closePath();
    }, main, ink, 1.05);
    line(ctx, r, (c) => { c.moveTo(-r * 0.62, -r * 0.52); c.quadraticCurveTo(0, -r * 0.4, r * 0.62, -r * 0.52); }, accent, 1.1);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.24, r * 0.085, ink);
    smile(ctx, r, 0, -r * 0.06, r * 0.12, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.34, r * 1.0, r * 0.16, r * 0.07), accent, ink, 0.7);
  } else {
    // ghostgalleon
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.86, r * 0.3);
      c.lineTo(r * 0.86, r * 0.3);
      c.quadraticCurveTo(r * 0.64, r * 0.76, r * 0.2, r * 0.8);
      c.lineTo(-r * 0.4, r * 0.8);
      c.quadraticCurveTo(-r * 0.74, r * 0.7, -r * 0.86, r * 0.3);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.08, -r * 0.84, r * 0.16, r * 1.1, r * 0.05), light, ink, 0.9);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.82);
      c.quadraticCurveTo(r * 0.72, -r * 0.62, r * 0.6, r * 0.16);
      c.lineTo(0, r * 0.16);
      c.closePath();
    }, light, ink, 0.95);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.54);
      c.quadraticCurveTo(-r * 0.54, -r * 0.42, -r * 0.48, r * 0.16);
      c.lineTo(0, r * 0.16);
      c.closePath();
    }, accent, ink, 0.85);
    eyes(ctx, r, -r * 0.46, r * 0.1, r * 0.46, r * 0.085, ink);
    dot(ctx, 0, -r * 0.96, r * 0.12, accent, 0.2);
    void reduced;
    void phase;
  }
}

/* ------------------------------------------------------------------ */
/* FROST                                                               */
/* ------------------------------------------------------------------ */

function drawFrost(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'crystalstar') {
    ctx.save();
    ctx.rotate((reduced ? 0.4 : phase * 0.05) + 0.15);
    for (let i = 0; i < 3; i++) {
      ctx.rotate(Math.PI / 3);
      line(ctx, r, (c) => { c.moveTo(-r * 0.9, 0); c.lineTo(r * 0.9, 0); }, ink, 2.6);
      line(ctx, r, (c) => { c.moveTo(-r * 0.78, 0); c.lineTo(r * 0.78, 0); }, main, 1.35);
      line(ctx, r, (c) => { c.moveTo(r * 0.58, 0); c.lineTo(r * 0.74, -r * 0.16); c.moveTo(r * 0.58, 0); c.lineTo(r * 0.74, r * 0.16); }, accent, 1.1);
    }
    ctx.restore();
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.34), light, ink, 0.95);
    eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.04, r * 0.065, ink);
    smile(ctx, r, 0, r * 0.1, r * 0.09, ink);
  } else if (form === 'iceblock') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.64, -r * 0.72, r * 1.28, r * 1.44, r * 0.16), main, ink, 1.15);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.46, -r * 0.5], [r * 0.4, -r * 0.5], [-r * 0.06, r * 0.56], [-r * 0.46, r * 0.56]]), light, ink, 0.55);
    line(ctx, r, (c) => { c.moveTo(-r * 0.34, -r * 0.36); c.lineTo(-r * 0.06, -r * 0.36); c.moveTo(-r * 0.34, -r * 0.16); c.lineTo(-r * 0.18, -r * 0.16); }, accent, 1.2);
    line(ctx, r, (c) => { c.moveTo(r * 0.2, -r * 0.6); c.lineTo(r * 0.42, -r * 0.26); }, accent, 1.15);
    eyes(ctx, r, -r * 0.18, r * 0.2, r * 0.08, r * 0.1, ink);
    smile(ctx, r, 0, r * 0.32, r * 0.14, ink);
    dot(ctx, r * 0.38, r * 0.46, r * 0.08, light);
    dot(ctx, -r * 0.46, r * 0.42, r * 0.06, accent);
  } else if (form === 'knitscarf') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.68, -r * 0.34, r * 1.36, r * 0.46, r * 0.2), main, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.22, r * 0.06);
      c.lineTo(r * 0.64, r * 0.06);
      c.lineTo(r * 0.52, r * 0.94);
      c.lineTo(r * 0.14, r * 0.94);
      c.closePath();
    }, main, ink, 1.05);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.58, r * 0.06);
      c.lineTo(-r * 0.22, r * 0.06);
      c.lineTo(-r * 0.14, r * 0.72);
      c.lineTo(-r * 0.48, r * 0.86);
      c.closePath();
    }, main, ink, 1.05);
    for (let i = -1; i <= 1; i++) {
      line(ctx, r, (c) => { c.moveTo(i * r * 0.34 - r * 0.04, -r * 0.22); c.lineTo(i * r * 0.34, r * 0.04); }, accent, 1.15);
    }
    line(ctx, r, (c) => { c.moveTo(-r * 0.5, r * 0.28); c.lineTo(-r * 0.32, r * 0.3); c.moveTo(r * 0.24, r * 0.36); c.lineTo(r * 0.42, r * 0.3); }, light, 1.2);
    eyes(ctx, r, -r * 0.2, r * 0.2, -r * 0.12, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.08, r * 0.12, ink);
    for (let i = 0; i < 3; i++) {
      line(ctx, r, (c) => { c.moveTo(-r * 0.54 + i * r * 0.13, r * 0.86); c.lineTo(-r * 0.56 + i * r * 0.13, r * 1.02); }, accent, 0.9);
    }
  } else if (form === 'furboot') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.34, -r * 0.5);
      c.lineTo(r * 0.28, -r * 0.5);
      c.lineTo(r * 0.28, r * 0.28);
      c.quadraticCurveTo(r * 0.7, r * 0.28, r * 0.68, r * 0.62);
      c.lineTo(-r * 0.34, r * 0.62);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.46, -r * 0.82, r * 0.86, r * 0.36, r * 0.18), light, ink, 1);
    for (let i = -1; i <= 1; i++) dot(ctx, i * r * 0.24, -r * 0.82, r * 0.08, accent);
    line(ctx, r, (c) => { c.moveTo(-r * 0.34, r * 0.62); c.lineTo(r * 0.68, r * 0.62); }, accent, 1.5);
    eyes(ctx, r, -r * 0.06, r * 0.18, -r * 0.14, r * 0.08, ink);
    smile(ctx, r, r * 0.06, r * 0.04, r * 0.1, ink);
  } else if (form === 'icewing') {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        fillShape(ctx, r, (c) => poly(c, [[side * r * 0.16, r * (0.1 + i * 0.16)], [side * r * (0.96 - i * 0.12), -r * (0.5 - i * 0.34)], [side * r * (0.72 - i * 0.06), r * (0.34 + i * 0.12)]]), i === 1 ? accent : light, ink, 0.95);
      }
    }
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.14, r * 0.34, r * 0.46), main, ink, 1.1);
    eyes(ctx, r, -r * 0.13, r * 0.13, r * 0.02, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.2, r * 0.1, ink);
    dot(ctx, 0, -r * 0.34, r * 0.1, accent);
  } else if (form === 'iceskater') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.24, -r * 0.05, r * 0.48, r * 0.65, r * 0.16), main, ink, 1.05);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.38, r * 0.32), light, ink, 1);
    line(ctx, r, (c) => { c.moveTo(-r * 0.16, r * 0.16); c.lineTo(-r * 0.64, r * 0.04); }, ink, 1.3);
    line(ctx, r, (c) => { c.moveTo(r * 0.16, r * 0.16); c.lineTo(r * 0.64, -r * 0.04); }, ink, 1.3);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.34, r * 0.62, r * 0.68, r * 0.22, r * 0.1), accent, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(-r * 0.4, r * 0.94); c.lineTo(r * 0.46, r * 0.94); }, ink, 1.4);
    eyes(ctx, r, -r * 0.13, r * 0.13, -r * 0.38, r * 0.075, ink);
    smile(ctx, r, 0, -r * 0.24, r * 0.1, ink);
    void reduced;
  } else if (form === 'snowglobe') {
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.16, r * 0.68), light, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.72, r * 0.58, r * 0.2), accent, ink, 1);
    line(ctx, r, (c) => { c.arc(0, -r * 0.16, r * 0.5, 0, TAU); }, main, 0.8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.4;
      dot(ctx, Math.cos(a) * r * 0.42, -r * 0.16 + Math.sin(a) * r * 0.42, r * 0.055, i % 2 === 0 ? accent : main);
    }
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.16, r * 0.08, ink);
    smile(ctx, r, 0, -r * 0.02, r * 0.11, ink);
  } else if (form === 'polarpal') {
    fillShape(ctx, r, (c) => circle(c, -r * 0.5, -r * 0.6, r * 0.24), main, ink, 1);
    fillShape(ctx, r, (c) => circle(c, r * 0.5, -r * 0.6, r * 0.24), main, ink, 1);
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.68, r * 0.64), light, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.22, r * 0.36, r * 0.28), main, ink, 0.8);
    eyes(ctx, r, -r * 0.24, r * 0.24, -r * 0.12, r * 0.1, ink);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.13, r * 0.1), ink, ink, 0.5);
    smile(ctx, r, 0, r * 0.3, r * 0.13, ink);
    dot(ctx, -r * 0.5, -r * 0.66, r * 0.08, accent);
    dot(ctx, r * 0.5, -r * 0.66, r * 0.08, accent);
  } else if (form === 'glacierguard') {
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.68, -r * 0.62], [0, -r * 0.94], [r * 0.68, -r * 0.62], [r * 0.6, r * 0.42], [0, r * 0.92], [-r * 0.6, r * 0.42]]), main, ink, 1.15);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.4, -r * 0.52], [0, -r * 0.74], [r * 0.4, -r * 0.52], [r * 0.32, r * 0.22], [0, r * 0.54], [-r * 0.32, r * 0.22]]), light, ink, 0.8);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.2, -r * 0.94], [0, -r * 1.12], [r * 0.2, -r * 0.94]]), accent, ink, 0.75);
    dot(ctx, 0, r * 0.18, r * 0.16, accent, 0.2);
    eyes(ctx, r, -r * 0.18, r * 0.18, -r * 0.14, r * 0.09, ink);
    smile(ctx, r, 0, r * 0.02, r * 0.12, ink);
  } else {
    // auroracrown
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.78, r * 0.08);
      c.lineTo(-r * 0.62, -r * 0.62);
      c.lineTo(-r * 0.26, -r * 0.24);
      c.lineTo(0, -r * 0.82);
      c.lineTo(r * 0.26, -r * 0.24);
      c.lineTo(r * 0.62, -r * 0.62);
      c.lineTo(r * 0.78, r * 0.08);
      c.closePath();
    }, main, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(-r * 0.68, -r * 0.18); c.quadraticCurveTo(0, r * 0.12, r * 0.68, -r * 0.18); }, accent, 1.5);
    line(ctx, r, (c) => { c.moveTo(-r * 0.7, r * 0.04); c.quadraticCurveTo(0, r * 0.34, r * 0.7, r * 0.04); }, light, 1.25);
    dot(ctx, -r * 0.62, -r * 0.62, r * 0.1, accent);
    dot(ctx, 0, -r * 0.82, r * 0.12, light);
    dot(ctx, r * 0.62, -r * 0.62, r * 0.1, accent);
    eyes(ctx, r, -r * 0.22, r * 0.22, r * 0.34, r * 0.09, ink);
    smile(ctx, r, 0, r * 0.5, r * 0.13, ink);
    void reduced;
  }
  void phase;
}

/* ------------------------------------------------------------------ */
/* DINO PARK                                                           */
/* ------------------------------------------------------------------ */

function drawDinoPark(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'speckledegg') {
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.98);
      c.quadraticCurveTo(r * 0.72, -r * 0.36, r * 0.66, r * 0.28);
      c.quadraticCurveTo(r * 0.5, r * 0.9, 0, r * 0.94);
      c.quadraticCurveTo(-r * 0.5, r * 0.9, -r * 0.66, r * 0.28);
      c.quadraticCurveTo(-r * 0.72, -r * 0.36, 0, -r * 0.98);
      c.closePath();
    }, main, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(-r * 0.34, -r * 0.6); c.lineTo(-r * 0.12, -r * 0.4); c.lineTo(-r * 0.24, -r * 0.22); c.lineTo(r * 0.02, -r * 0.06); }, ink, 1.05);
    for (const [x, y, s] of [[-0.36, 0.2, 0.1], [0.3, 0.34, 0.12], [0.4, -0.1, 0.08], [-0.18, 0.56, 0.09]]) dot(ctx, x * r, y * r, s * r, accent);
    eyes(ctx, r, -r * 0.18, r * 0.18, r * 0.22, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.4, r * 0.11, ink);
  } else if (form === 'bonehorn') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.46, r * 0.7);
      c.quadraticCurveTo(-r * 0.8, r * 0.02, -r * 0.18, -r * 0.56);
      c.quadraticCurveTo(r * 0.3, -r * 0.98, r * 0.44, -r * 0.74);
      c.quadraticCurveTo(r * 0.06, -r * 0.4, -r * 0.18, r * 0.16);
      c.quadraticCurveTo(-r * 0.24, r * 0.48, -r * 0.08, r * 0.72);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.56, r * 0.48], [r * 0.14, r * 0.48], [r * 0.04, r * 0.96], [-r * 0.42, r * 0.96]]), light, ink, 1);
    for (let i = 0; i < 3; i++) {
      line(ctx, r, (c) => { c.moveTo(-r * 0.46 + i * r * 0.1, r * 0.58); c.lineTo(-r * 0.34 + i * r * 0.1, r * 0.82); }, accent, 1);
    }
    eyes(ctx, r, -r * 0.36, -r * 0.14, r * 0.72, r * 0.07, ink);
    smile(ctx, r, -r * 0.25, r * 0.86, r * 0.1, ink);
    dot(ctx, r * 0.3, -r * 0.74, r * 0.08, accent);
  } else if (form === 'tinyclaw') {
    for (let i = -1; i <= 1; i++) {
      fillShape(ctx, r, (c) => {
        c.moveTo(i * r * 0.42 - r * 0.16, r * 0.5);
        c.quadraticCurveTo(i * r * 0.5, -r * 0.2, i * r * 0.42, -r * 0.86);
        c.quadraticCurveTo(i * r * 0.42 + r * 0.14, -r * 0.28, i * r * 0.42 + r * 0.22, r * 0.5);
        c.closePath();
      }, i === 0 ? light : accent, ink, 1.05);
    }
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.62, r * 0.76, r * 0.3), main, ink, 1);
    eyes(ctx, r, -r * 0.24, r * 0.24, r * 0.5, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.66, r * 0.12, ink);
  } else if (form === 'tailspike') {
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.74, r * 0.48);
      c.quadraticCurveTo(r * 0.38, -r * 0.58, -r * 0.46, -r * 0.42);
      c.quadraticCurveTo(-r * 0.82, -r * 0.3, -r * 0.72, r * 0.08);
      c.quadraticCurveTo(-r * 0.34, r * 0.02, r * 0.02, r * 0.34);
      c.quadraticCurveTo(r * 0.34, r * 0.62, r * 0.58, r * 0.86);
      c.closePath();
    }, main, ink, 1.15);
    for (let i = 0; i < 4; i++) {
      const x = -r * 0.66 + i * r * 0.28;
      const y = -r * 0.46 - (i % 2) * r * 0.16;
      fillShape(ctx, r, (c) => poly(c, [[x - r * 0.12, y + r * 0.16], [x, y - r * 0.28], [x + r * 0.12, y + r * 0.16]]), accent, ink, 0.75);
    }
    eyes(ctx, r, r * 0.18, r * 0.42, r * 0.42, r * 0.085, ink);
    smile(ctx, r, r * 0.34, r * 0.6, r * 0.11, ink);
  } else if (form === 'diplodocus') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.9, r * 0.34);
      c.quadraticCurveTo(-r * 0.66, -r * 0.2, -r * 0.18, r * 0.06);
      c.quadraticCurveTo(r * 0.18, r * 0.24, r * 0.14, -r * 0.38);
      c.quadraticCurveTo(r * 0.12, -r * 0.72, r * 0.42, -r * 0.68);
      c.quadraticCurveTo(r * 0.7, -r * 0.64, r * 0.62, -r * 0.32);
      c.quadraticCurveTo(r * 0.48, -r * 0.4, r * 0.48, -r * 0.12);
      c.quadraticCurveTo(r * 0.56, r * 0.48, r * 0.2, r * 0.74);
      c.quadraticCurveTo(-r * 0.34, r * 0.92, -r * 0.9, r * 0.34);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, r * 0.48, -r * 0.5, r * 0.07), ink, ink, 0.3);
    dot(ctx, r * 0.58, -r * 0.54, r * 0.03, light);
    for (let i = 0; i < 3; i++) dot(ctx, -r * 0.34 + i * r * 0.3, r * 0.32 + (i % 2) * r * 0.08, r * 0.1, accent);
    line(ctx, r, (c) => { c.moveTo(-r * 0.18, r * 0.64); c.lineTo(-r * 0.22, r * 0.94); c.moveTo(r * 0.16, r * 0.66); c.lineTo(r * 0.2, r * 0.94); }, ink, 1.2);
    void reduced;
  } else if (form === 'raptorfoot') {
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.46, r * 0.48, r * 0.24), light, ink, 1);
    for (let i = -1; i <= 1; i++) {
      fillShape(ctx, r, (c) => {
        c.moveTo(i * r * 0.34 - r * 0.12, r * 0.36);
        c.quadraticCurveTo(i * r * 0.48, -r * 0.1, i * r * 0.4, -r * 0.7);
        c.quadraticCurveTo(i * r * 0.62, -r * 0.28, i * r * 0.22, r * 0.42);
        c.closePath();
      }, main, ink, 1);
      fillShape(ctx, r, (c) => poly(c, [[i * r * 0.4 - r * 0.1, -r * 0.64], [i * r * 0.38, -r * 1.0], [i * r * 0.4 + r * 0.14, -r * 0.56]]), accent, ink, 0.7);
    }
    eyes(ctx, r, -r * 0.2, r * 0.2, r * 0.42, r * 0.075, ink);
    smile(ctx, r, 0, r * 0.58, r * 0.11, ink);
  } else if (form === 'amberdrop') {
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.94);
      c.quadraticCurveTo(r * 0.72, -r * 0.02, r * 0.58, r * 0.42);
      c.quadraticCurveTo(r * 0.4, r * 0.9, 0, r * 0.9);
      c.quadraticCurveTo(-r * 0.4, r * 0.9, -r * 0.58, r * 0.42);
      c.quadraticCurveTo(-r * 0.72, -r * 0.02, 0, -r * 0.94);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.2, r * 0.34, r * 0.26), accent, ink, 0.85);
    line(ctx, r, (c) => { c.moveTo(-r * 0.16, r * 0.2); c.lineTo(r * 0.16, r * 0.2); c.moveTo(0, r * 0.04); c.lineTo(0, r * 0.36); }, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, -r * 0.06, r * 0.18, r * 0.1), light, ink, 0.6);
    dot(ctx, -r * 0.36, r * 0.36, r * 0.2, light, 0.2);
    eyes(ctx, r, -r * 0.14, r * 0.14, r * 0.58, r * 0.065, ink);
  } else if (form === 'fernsnack') {
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.12, r * 0.92);
      c.quadraticCurveTo(-r * 0.8, r * 0.2, -r * 0.32, -r * 0.58);
      c.quadraticCurveTo(0, -r * 0.94, r * 0.56, -r * 0.66);
    }, ink, 2);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.12, r * 0.92);
      c.quadraticCurveTo(-r * 0.8, r * 0.2, -r * 0.32, -r * 0.58);
      c.quadraticCurveTo(0, -r * 0.94, r * 0.56, -r * 0.66);
    }, main, 1.15);
    for (let i = 0; i < 6; i++) {
      const k = i / 5;
      const x = -r * 0.36 + k * r * 0.7;
      const y = -r * 0.56 + k * r * 0.1 + Math.sin(k * Math.PI) * r * 0.12;
      fillShape(ctx, r, (c) => ellipse(c, x, y + r * 0.14, r * 0.2, r * 0.1, k * 0.9), i % 2 === 0 ? accent : light, ink, 0.7);
      fillShape(ctx, r, (c) => ellipse(c, x - r * 0.16, y - r * 0.14, r * 0.16, r * 0.08, -k * 0.9), i % 2 === 0 ? light : accent, ink, 0.7);
    }
    fillShape(ctx, r, (c) => circle(c, -r * 0.22, -r * 0.48, r * 0.28), accent, ink, 0.75);
    eyes(ctx, r, -r * 0.28, -r * 0.14, -r * 0.5, r * 0.055, ink);
    smile(ctx, r, -r * 0.21, -r * 0.4, r * 0.08, ink);
    void reduced;
  } else if (form === 'fossilking') {
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.64, r * 0.6), light, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.3, r * 0.44, r * 0.6, r * 0.34, r * 0.1), light, ink, 0.95);
    for (const x of [-0.24, 0.24]) fillShape(ctx, r, (c) => circle(c, x * r, r * 0.02, r * 0.18), ink, ink, 0.4);
    for (const x of [-0.08, 0.08]) dot(ctx, x * r, r * 0.62, r * 0.045, ink);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.58, -r * 0.42);
      c.lineTo(-r * 0.64, -r * 0.94);
      c.lineTo(-r * 0.26, -r * 0.66);
      c.lineTo(0, -r * 1.04);
      c.lineTo(r * 0.26, -r * 0.66);
      c.lineTo(r * 0.64, -r * 0.94);
      c.lineTo(r * 0.58, -r * 0.42);
      c.closePath();
    }, accent, ink, 1.05);
    dot(ctx, 0, -r * 0.72, r * 0.08, light);
    line(ctx, r, (c) => { c.moveTo(-r * 0.2, r * 0.82); c.lineTo(-r * 0.28, r * 1.04); c.moveTo(r * 0.2, r * 0.82); c.lineTo(r * 0.28, r * 1.04); }, ink, 1);
    void reduced;
  } else {
    // meteorrex
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.76, r * 0.16);
      c.quadraticCurveTo(-r * 0.4, -r * 0.76, r * 0.22, -r * 0.6);
      c.quadraticCurveTo(r * 0.86, -r * 0.44, r * 0.7, r * 0.18);
      c.quadraticCurveTo(r * 0.56, r * 0.56, r * 0.1, r * 0.54);
      c.quadraticCurveTo(-r * 0.26, r * 0.5, -r * 0.34, r * 0.2);
      c.lineTo(-r * 0.76, r * 0.38);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.36, r * 0.26], [r * 0.66, r * 0.44], [r * 0.34, r * 0.46]]), accent, ink, 0.7);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.74, r * 0.04], [-r * 1.02, -r * 0.12], [-r * 0.78, r * 0.24]]), light, ink, 0.8);
    line(ctx, r, (c) => { c.moveTo(-r * 0.82, r * 0.08); c.lineTo(-r * 1.1, -r * 0.18); }, accent, 1.3);
    eyes(ctx, r, r * 0.02, r * 0.34, -r * 0.18, r * 0.105, ink);
    line(ctx, r, (c) => { c.moveTo(r * 0.04, r * 0.18); c.quadraticCurveTo(r * 0.3, r * 0.3, r * 0.56, r * 0.2); }, ink, 0.95);
    for (let i = 0; i < 3; i++) dot(ctx, r * (0.42 + i * 0.1), r * 0.1, r * 0.04, light);
    dot(ctx, -r * 0.44, -r * 0.38, r * 0.1, light, 0.2);
    void phase;
  }
}

/* ------------------------------------------------------------------ */
/* BLOOM                                                               */
/* ------------------------------------------------------------------ */

function drawBloom(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'petalpuff') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + (reduced ? 0.2 : Math.sin(phase) * 0.04);
      fillShape(ctx, r, (c) => ellipse(c, Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.28, r * 0.18, a), i % 2 === 0 ? main : accent, ink, 0.8);
    }
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.46), light, ink, 1);
    eyes(ctx, r, -r * 0.15, r * 0.15, -r * 0.04, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.12, r * 0.1, ink);
  } else if (form === 'potsprout') {
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.54, -r * 0.1], [r * 0.54, -r * 0.1], [r * 0.4, r * 0.82], [-r * 0.4, r * 0.82]]), main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.62, -r * 0.24, r * 1.24, r * 0.24, r * 0.08), light, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.24); c.lineTo(0, -r * 0.62); }, ink, 1.35);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.28, -r * 0.66, r * 0.3, r * 0.18, 0.45), accent, ink, 0.85);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.28, -r * 0.7, r * 0.3, r * 0.18, -0.45), accent, ink, 0.85);
    eyes(ctx, r, -r * 0.16, r * 0.16, r * 0.2, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.36, r * 0.11, ink);
    dot(ctx, 0, -r * 0.78, r * 0.08, light);
  } else if (form === 'spotbug') {
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.16, r * 0.66, r * 0.56), main, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.46, r * 0.3), ink, ink, 0.5);
    line(ctx, r, (c) => { c.moveTo(-r * 0.14, -r * 0.7); c.lineTo(-r * 0.34, -r * 0.98); c.moveTo(r * 0.14, -r * 0.7); c.lineTo(r * 0.34, -r * 0.98); }, ink, 1.1);
    dot(ctx, -r * 0.34, -r * 1.0, r * 0.08, accent);
    dot(ctx, r * 0.34, -r * 1.0, r * 0.08, accent);
    for (const [x, y, s] of [[-0.3, 0.08, 0.12], [0.28, 0.02, 0.1], [-0.1, 0.42, 0.11], [0.36, 0.4, 0.08]]) dot(ctx, x * r, y * r, s * r, accent);
    eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.48, r * 0.07, light);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.28); c.lineTo(0, r * 0.66); }, ink, 0.9);
  } else if (form === 'dewdrop') {
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.96);
      c.quadraticCurveTo(r * 0.74, -r * 0.04, r * 0.6, r * 0.42);
      c.quadraticCurveTo(r * 0.42, r * 0.9, 0, r * 0.9);
      c.quadraticCurveTo(-r * 0.42, r * 0.9, -r * 0.6, r * 0.42);
      c.quadraticCurveTo(-r * 0.74, -r * 0.04, 0, -r * 0.96);
      c.closePath();
    }, light, ink, 1.15);
    line(ctx, r, (c) => { c.arc(-r * 0.14, r * 0.12, r * 0.34, Math.PI * 0.85, Math.PI * 1.35); }, main, 1.5);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.3, r * 0.38, r * 0.26), main, ink, 0.65);
    eyes(ctx, r, -r * 0.16, r * 0.16, r * 0.24, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.42, r * 0.11, ink);
    dot(ctx, r * 0.36, -r * 0.08, r * 0.09, accent);
    dot(ctx, -r * 0.4, r * 0.1, r * 0.06, accent);
  } else if (form === 'bumblepal') {
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.46, -r * 0.36, r * 0.36, r * 0.2, -0.5), light, ink, 0.85);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.46, -r * 0.36, r * 0.36, r * 0.2, 0.5), light, ink, 0.85);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.72, r * 0.5), main, ink, 1.15);
    for (const x of [-0.26, 0.1, 0.42]) {
      fillShape(ctx, r, (c) => ellipse(c, x * r, r * 0.12, r * 0.1, r * 0.44), ink, ink, 0.4);
    }
    line(ctx, r, (c) => { c.moveTo(-r * 0.2, -r * 0.38); c.lineTo(-r * 0.34, -r * 0.76); c.moveTo(r * 0.2, -r * 0.38); c.lineTo(r * 0.34, -r * 0.76); }, ink, 1.05);
    dot(ctx, -r * 0.34, -r * 0.78, r * 0.08, accent);
    dot(ctx, r * 0.34, -r * 0.78, r * 0.08, accent);
    eyes(ctx, r, -r * 0.2, r * 0.2, r * 0.04, r * 0.095, ink);
    smile(ctx, r, 0, r * 0.24, r * 0.12, ink);
  } else if (form === 'sunbloom') {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      fillShape(ctx, r, (c) => ellipse(c, Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68, r * 0.24, r * 0.12, a), i % 2 === 0 ? accent : light, ink, 0.75);
    }
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.46), main, ink, 1.1);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.04, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.12, r * 0.11, ink);
    void reduced;
  } else if (form === 'vinewrap') {
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.72, r * 0.86);
      c.quadraticCurveTo(-r * 0.82, -r * 0.1, -r * 0.18, -r * 0.26);
      c.quadraticCurveTo(r * 0.5, -r * 0.38, r * 0.62, -r * 0.84);
      c.quadraticCurveTo(r * 0.9, -r * 0.1, r * 0.2, r * 0.2);
      c.quadraticCurveTo(-r * 0.32, r * 0.42, r * 0.1, r * 0.86);
    }, ink, 2.2);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.72, r * 0.86);
      c.quadraticCurveTo(-r * 0.82, -r * 0.1, -r * 0.18, -r * 0.26);
      c.quadraticCurveTo(r * 0.5, -r * 0.38, r * 0.62, -r * 0.84);
      c.quadraticCurveTo(r * 0.9, -r * 0.1, r * 0.2, r * 0.2);
      c.quadraticCurveTo(-r * 0.32, r * 0.42, r * 0.1, r * 0.86);
    }, main, 1.25);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.5, -r * 0.2, r * 0.3, r * 0.16, -0.6), accent, ink, 0.85);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.46, r * 0.12, r * 0.3, r * 0.16, 0.5), light, ink, 0.85);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.14, -r * 0.62, r * 0.26, r * 0.14, 0.6), accent, ink, 0.85);
    eyes(ctx, r, -r * 0.14, r * 0.14, r * 0.38, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.52, r * 0.1, ink);
  } else if (form === 'wateringcan') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.44, -r * 0.22, r * 0.88, r * 0.86, r * 0.16), main, ink, 1.15);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.34, r * 0.12], [r * 0.94, -r * 0.3], [r * 1.02, r * 0.02], [r * 0.42, r * 0.48]]), main, ink, 1.05);
    fillShape(ctx, r, (c) => ellipse(c, r * 1.04, -r * 0.12, r * 0.14, r * 0.22, 0.5), accent, ink, 0.85);
    line(ctx, r, (c) => { c.arc(-r * 0.42, r * 0.06, r * 0.42, Math.PI * 0.5, Math.PI * 1.5); }, ink, 1.8);
    line(ctx, r, (c) => { c.moveTo(-r * 0.42, -r * 0.18); c.quadraticCurveTo(-r * 0.96, -r * 0.42, -r * 0.86, r * 0.14); }, ink, 1.4);
    for (const [x, y, s] of [[0.86, -0.56, 0.07], [0.66, -0.72, 0.06], [1.02, -0.8, 0.06]]) dot(ctx, x * r, y * r, s * r, accent);
    eyes(ctx, r, -r * 0.16, r * 0.16, r * 0.06, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.24, r * 0.11, ink);
    void reduced;
  } else if (form === 'flowerqueen') {
    for (let i = -2; i <= 2; i++) {
      fillShape(ctx, r, (c) => ellipse(c, i * r * 0.28, -r * 0.66 - Math.abs(i) * r * 0.06, r * 0.2, r * 0.32, i * 0.25), i % 2 === 0 ? main : accent, ink, 0.85);
    }
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.14, r * 0.48), light, ink, 1.05);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.5, r * 0.14, r * 0.44), accent, ink, 0.9);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.3, r * 0.56, r * 0.28, r * 0.14, -0.4), accent, ink, 0.8);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.3, r * 0.62, r * 0.28, r * 0.14, 0.4), main, ink, 0.8);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.16, r * 0.085, ink);
    smile(ctx, r, 0, -r * 0.02, r * 0.11, ink);
  } else {
    // tinybiome
    fillShape(ctx, r, (c) => rrect(c, -r * 0.58, -r * 0.54, r * 1.16, r * 1.3, r * 0.18), light, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.42, -r * 0.72, r * 0.84, r * 0.22, r * 0.08), accent, ink, 0.85);
    line(ctx, r, (c) => { c.moveTo(-r * 0.5, r * 0.1); c.lineTo(r * 0.5, r * 0.1); }, main, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.22, r * 0.0, r * 0.14, r * 0.38, 0.15), main, ink, 0.8);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.22, r * 0.04, r * 0.16, r * 0.3, -0.2), accent, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.34, r * 0.18), accent, ink, 0.75);
    eyes(ctx, r, -r * 0.24, r * 0.24, r * 0.34, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.5, r * 0.13, ink);
    line(ctx, r, (c) => { c.moveTo(-r * 0.36, -r * 0.44); c.lineTo(-r * 0.36, -r * 0.26); }, WHITE, 1.1);
    void reduced;
  }
  void phase;
}

/* ------------------------------------------------------------------ */
/* GHOSTS                                                              */
/* ------------------------------------------------------------------ */

function drawGhosts(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'blanketboo') {
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.9);
      c.quadraticCurveTo(r * 0.78, -r * 0.8, r * 0.72, r * 0.14);
      c.lineTo(r * 0.72, r * 0.68);
      c.quadraticCurveTo(r * 0.42, r * 0.44, r * 0.22, r * 0.78);
      c.quadraticCurveTo(0, r * 0.98, -r * 0.22, r * 0.72);
      c.quadraticCurveTo(-r * 0.46, r * 0.4, -r * 0.72, r * 0.7);
      c.lineTo(-r * 0.72, r * 0.14);
      c.quadraticCurveTo(-r * 0.78, -r * 0.8, 0, -r * 0.9);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.24, -r * 0.16, r * 0.12, r * 0.18), ink, ink, 0.3);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.24, -r * 0.16, r * 0.12, r * 0.18), ink, ink, 0.3);
    line(ctx, r, (c) => { c.moveTo(-r * 0.12, r * 0.16); c.quadraticCurveTo(0, r * 0.3, r * 0.12, r * 0.16); }, ink, 0.9);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.62, r * 0.02, r * 0.2, r * 0.12, -0.3), light, ink, 0.75);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.62, r * 0.02, r * 0.2, r * 0.12, 0.3), light, ink, 0.75);
    line(ctx, r, (c) => { c.moveTo(-r * 0.2, -r * 0.3); c.quadraticCurveTo(0, -r * 0.2, r * 0.2, -r * 0.3); }, accent, 0.8);
    dot(ctx, -r * 0.5, r * 0.08, r * 0.14, light);
    dot(ctx, r * 0.5, r * 0.08, r * 0.14, light);
  } else if (form === 'boolantern') {
    line(ctx, r, (c) => { c.arc(0, -r * 0.62, r * 0.32, Math.PI, TAU); }, ink, 1.7);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.48, -r * 0.6, r * 0.96, r * 1.34, r * 0.18), main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 0.34, r * 0.68, r * 0.82, r * 0.12), light, ink, 0.8);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.88, r * 1.12, r * 0.28, r * 0.1), accent, ink, 0.9);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.7, r * 1.0, r * 0.22, r * 0.08), accent, ink, 0.85);
    eyes(ctx, r, -r * 0.18, r * 0.18, r * 0.04, r * 0.09, ink);
    smile(ctx, r, 0, r * 0.26, r * 0.13, ink);
    void reduced;
  } else if (form === 'chainlink') {
    for (let i = 0; i < 3; i++) {
      const x = -r * 0.62 + i * r * 0.6;
      line(ctx, r, (c) => { c.arc(x, i % 2 === 0 ? r * 0.2 : -r * 0.14, r * 0.34, 0, TAU); }, ink, 2.2);
      line(ctx, r, (c) => { c.arc(x, i % 2 === 0 ? r * 0.2 : -r * 0.14, r * 0.34, 0, TAU); }, i === 1 ? accent : main, 1.25);
    }
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.86, r * 0.22), light, ink, 0.8);
    eyes(ctx, r, -r * 0.08, r * 0.08, r * 0.84, r * 0.055, ink);
    dot(ctx, 0, r * 0.96, r * 0.03, accent);
  } else if (form === 'tombslab') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.6, r * 0.88);
      c.lineTo(-r * 0.6, -r * 0.22);
      c.quadraticCurveTo(-r * 0.58, -r * 0.9, 0, -r * 0.94);
      c.quadraticCurveTo(r * 0.58, -r * 0.9, r * 0.6, -r * 0.22);
      c.lineTo(r * 0.6, r * 0.88);
      c.closePath();
    }, main, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.6); c.lineTo(0, r * 0.2); c.moveTo(-r * 0.28, -r * 0.36); c.lineTo(r * 0.28, -r * 0.36); }, accent, 1.7);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.72, r * 0.84, r * 1.44, r * 0.2, r * 0.08), light, ink, 0.85);
    eyes(ctx, r, -r * 0.2, r * 0.2, r * 0.42, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.58, r * 0.11, ink);
    dot(ctx, 0, -r * 0.8, r * 0.12, accent, 0.2);
    dot(ctx, -r * 0.42, r * 0.28, r * 0.06, accent);
  } else if (form === 'batwing') {
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.08);
      c.quadraticCurveTo(-r * 0.46, -r * 0.8, -r * 0.96, -r * 0.38);
      c.quadraticCurveTo(-r * 0.72, -r * 0.22, -r * 0.78, r * 0.2);
      c.quadraticCurveTo(-r * 0.52, r * 0.14, -r * 0.44, r * 0.44);
      c.quadraticCurveTo(-r * 0.24, r * 0.2, 0, r * 0.36);
      c.quadraticCurveTo(r * 0.24, r * 0.2, r * 0.44, r * 0.44);
      c.quadraticCurveTo(r * 0.52, r * 0.14, r * 0.78, r * 0.2);
      c.quadraticCurveTo(r * 0.72, -r * 0.22, r * 0.96, -r * 0.38);
      c.quadraticCurveTo(r * 0.46, -r * 0.8, 0, -r * 0.08);
      c.closePath();
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.08, r * 0.22, r * 0.32), accent, ink, 0.85);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.16, -r * 0.18], [-r * 0.3, -r * 0.56], [-r * 0.02, -r * 0.3]]), ink, ink, 0.4);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.16, -r * 0.18], [r * 0.3, -r * 0.56], [r * 0.02, -r * 0.3]]), ink, ink, 0.4);
    eyes(ctx, r, -r * 0.09, r * 0.09, r * 0.06, r * 0.055, ink);
    void reduced;
  } else if (form === 'webspinner') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      line(ctx, r, (c) => { c.moveTo(0, 0); c.lineTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); }, i % 2 === 0 ? ink : main, 0.75);
    }
    for (const rad of [0.34, 0.58, 0.82]) {
      line(ctx, r, (c) => {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          const x = Math.cos(a) * r * rad;
          const y = Math.sin(a) * r * rad;
          if (i === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.closePath();
      }, main, 0.75);
    }
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.24), ink, ink, 0.4);
    eyes(ctx, r, -r * 0.1, r * 0.1, -r * 0.02, r * 0.05, light);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.24, r * 0.2, r * 0.28), ink, ink, 0.4);
    dot(ctx, 0, r * 0.22, r * 0.1, accent);
  } else if (form === 'mistpuff') {
    fillShape(ctx, r, (c) => {
      c.arc(-r * 0.42, r * 0.14, r * 0.4, 0, TAU);
      c.arc(r * 0.08, -r * 0.16, r * 0.5, 0, TAU);
      c.arc(r * 0.52, r * 0.16, r * 0.36, 0, TAU);
      c.arc(0, r * 0.42, r * 0.42, 0, TAU);
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, -r * 0.62, r * 0.3, r * 0.22), light, ink, 0.75);
    fillShape(ctx, r, (c) => circle(c, r * 0.68, r * 0.28, r * 0.2), main, ink, 0.75);
    dot(ctx, -r * 0.36, -r * 0.18, r * 0.26, accent, 0.2);
    dot(ctx, r * 0.4, r * 0.34, r * 0.22, light, 0.2);
    eyes(ctx, r, -r * 0.22, r * 0.2, r * 0.06, r * 0.095, ink);
    smile(ctx, r, 0, r * 0.26, r * 0.13, ink);
  } else if (form === 'bonekey') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.12, -r * 0.12); c.lineTo(-r * 0.12, r * 0.82); }, ink, 2.1);
    line(ctx, r, (c) => { c.moveTo(-r * 0.12, -r * 0.12); c.lineTo(-r * 0.12, r * 0.82); }, light, 1.25);
    fillShape(ctx, r, (c) => {
      c.arc(0, -r * 0.42, r * 0.44, 0, TAU);
      c.arc(0, -r * 0.42, r * 0.2, 0, TAU, true);
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, -r * 0.42, r * 0.08, r * 0.2), light, ink, 0.8);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.1, r * 0.44, r * 0.46, r * 0.24, r * 0.07), light, ink, 0.8);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.1, r * 0.7, r * 0.34, r * 0.2, r * 0.06), accent, ink, 0.75);
    eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.42, r * 0.07, ink);
    dot(ctx, 0, -r * 0.56, r * 0.04, light);
  } else if (form === 'spectralduke') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.68, r * 0.88);
      c.quadraticCurveTo(-r * 0.62, -r * 0.2, -r * 0.32, -r * 0.44);
      c.lineTo(r * 0.32, -r * 0.44);
      c.quadraticCurveTo(r * 0.62, -r * 0.2, r * 0.68, r * 0.88);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.38, r * 0.34), light, ink, 1);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.56, -r * 0.62], [-r * 0.3, -r * 1.0], [0, -r * 0.74], [r * 0.3, -r * 1.0], [r * 0.56, -r * 0.62]]), accent, ink, 0.95);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.46, -r * 0.66, r * 0.92, r * 0.14, r * 0.06), ink, ink, 0.4);
    eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.38, r * 0.075, ink);
    smile(ctx, r, 0, -r * 0.24, r * 0.1, ink);
    dot(ctx, 0, r * 0.3, r * 0.14, accent, 0.2);
    dot(ctx, 0, r * 0.3, r * 0.05, light);
    void reduced;
  } else {
    // phantongate
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.7, r * 0.9);
      c.lineTo(-r * 0.7, -r * 0.2);
      c.quadraticCurveTo(-r * 0.66, -r * 0.94, 0, -r * 0.96);
      c.quadraticCurveTo(r * 0.66, -r * 0.94, r * 0.7, -r * 0.2);
      c.lineTo(r * 0.7, r * 0.9);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.44, r * 0.86);
      c.lineTo(-r * 0.44, -r * 0.16);
      c.quadraticCurveTo(-r * 0.42, -r * 0.56, 0, -r * 0.6);
      c.quadraticCurveTo(r * 0.42, -r * 0.56, r * 0.44, -r * 0.16);
      c.lineTo(r * 0.44, r * 0.86);
      c.closePath();
    }, light, ink, 0.9);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.02, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.18, r * 0.12, ink);
    dot(ctx, -r * 0.54, r * 0.48, r * 0.24, accent, 0.2);
    dot(ctx, r * 0.54, r * 0.48, r * 0.24, accent, 0.2);
    dot(ctx, 0, -r * 0.76, r * 0.1, accent);
    void reduced;
  }
  void phase;
}

/* ------------------------------------------------------------------ */
/* SPELLBOOK                                                           */
/* ------------------------------------------------------------------ */

function drawSpellbook(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  if (form === 'runerock') {
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.7, r * 0.6], [-r * 0.6, -r * 0.34], [-r * 0.1, -r * 0.86], [r * 0.5, -r * 0.6], [r * 0.76, r * 0.08], [r * 0.42, r * 0.82], [-r * 0.24, r * 0.86]]), main, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(-r * 0.12, -r * 0.42); c.lineTo(r * 0.2, -r * 0.1); c.lineTo(-r * 0.2, r * 0.16); c.lineTo(r * 0.14, r * 0.48); }, accent, 1.7);
    line(ctx, r, (c) => { c.moveTo(r * 0.14, -r * 0.4); c.lineTo(-r * 0.14, r * 0.48); }, light, 1.2);
    line(ctx, r, (c) => { c.moveTo(-r * 0.48, r * 0.34); c.lineTo(-r * 0.3, r * 0.52); }, ink, 0.7);
    dot(ctx, r * 0.46, -r * 0.38, r * 0.08, light);
    eyes(ctx, r, -r * 0.26, r * 0.26, r * 0.26, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.42, r * 0.1, ink);
  } else if (form === 'wandspark') {
    ctx.save();
    ctx.rotate(-0.5);
    line(ctx, r, (c) => { c.moveTo(-r * 0.74, r * 0.5); c.lineTo(r * 0.34, -r * 0.34); }, ink, 2.3);
    line(ctx, r, (c) => { c.moveTo(-r * 0.74, r * 0.5); c.lineTo(r * 0.34, -r * 0.34); }, main, 1.35);
    fillShape(ctx, r, (c) => {
      star(c, r * 0.52, -r * 0.5, r * 0.42, r * 0.17, 5);
    }, accent, ink, 1);
    dot(ctx, r * 0.52, -r * 0.5, r * 0.14, light);
    eyes(ctx, r, r * 0.42, r * 0.62, -r * 0.5, r * 0.055, ink);
    smile(ctx, r, r * 0.52, -r * 0.36, r * 0.08, ink);
    ctx.restore();
    dot(ctx, -r * 0.42, -r * 0.6, r * 0.09, accent, 0.2);
    dot(ctx, r * 0.78, r * 0.14, r * 0.07, light, 0.2);
  } else if (form === 'capeclasp') {
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.56), main, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.34), light, ink, 0.9);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      line(ctx, r, (c) => { c.arc(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76, r * 0.18, 0, TAU); }, ink, 1.6);
      line(ctx, r, (c) => { c.arc(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76, r * 0.18, 0, TAU); }, i % 2 === 0 ? accent : light, 0.95);
    }
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.04, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.12, r * 0.1, ink);
  } else if (form === 'potionflask') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.26, -r * 0.34);
      c.lineTo(-r * 0.26, r * 0.06);
      c.quadraticCurveTo(-r * 0.72, r * 0.3, -r * 0.62, r * 0.7);
      c.quadraticCurveTo(-r * 0.4, r * 0.98, 0, r * 0.94);
      c.quadraticCurveTo(r * 0.4, r * 0.98, r * 0.62, r * 0.7);
      c.quadraticCurveTo(r * 0.72, r * 0.3, r * 0.26, r * 0.06);
      c.lineTo(r * 0.26, -r * 0.34);
      c.closePath();
    }, light, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.52, r * 0.5, r * 0.32), main, ink, 0.75);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.32, -r * 0.6, r * 0.64, r * 0.28, r * 0.08), accent, ink, 0.9);
    for (const [x, y, s] of [[-0.2, 0.36, 0.08], [0.22, 0.48, 0.07], [0.06, 0.7, 0.06]]) dot(ctx, x * r, y * r, s * r, accent);
    eyes(ctx, r, -r * 0.16, r * 0.16, r * 0.36, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.54, r * 0.1, ink);
    void reduced;
  } else if (form === 'moonbook') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.62, -r * 0.76, r * 1.24, r * 1.5, r * 0.12), main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.74, -r * 0.76, r * 0.24, r * 1.5, r * 0.08), accent, ink, 0.9);
    fillShape(ctx, r, (c) => {
      c.arc(r * 0.06, -r * 0.18, r * 0.32, 0, TAU);
      c.arc(r * 0.2, -r * 0.26, r * 0.28, 0, TAU, true);
    }, light, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(-r * 0.4, r * 0.46); c.lineTo(r * 0.46, r * 0.46); }, light, 1.5);
    eyes(ctx, r, -r * 0.1, r * 0.28, r * 0.16, r * 0.075, ink);
    smile(ctx, r, 0.2 * r, r * 0.28, r * 0.09, ink);
    dot(ctx, r * 0.5, -r * 0.54, r * 0.08, accent);
  } else if (form === 'scryorb') {
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.18, r * 0.58), main, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.28, r * 0.34, r * 0.2, -0.4), light, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.36, r * 0.54, r * 0.72, r * 0.2, r * 0.08), accent, ink, 0.95);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.5, r * 0.94], [0, r * 0.68], [r * 0.5, r * 0.94]]), main, ink, 0.95);
    eyes(ctx, r, -r * 0.18, r * 0.18, -r * 0.08, r * 0.09, ink);
    smile(ctx, r, 0, r * 0.1, r * 0.11, ink);
    dot(ctx, r * 0.4, -r * 0.56, r * 0.1, accent, 0.2);
  } else if (form === 'oldscroll') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.44, r * 1.12, r * 1.06, r * 0.12), light, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.72, -r * 0.58, r * 0.32, r * 1.3, r * 0.16), main, ink, 0.95);
    fillShape(ctx, r, (c) => rrect(c, r * 0.4, -r * 0.58, r * 0.32, r * 1.3, r * 0.16), main, ink, 0.95);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.2, -r * 0.08, r * 0.4, r * 0.26, r * 0.08), accent, ink, 0.85);
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.moveTo(-r * 0.34, -r * 0.26 + i * r * 0.12); c.lineTo(r * 0.34, -r * 0.26 + i * r * 0.12); }, ink, 0.65);
    eyes(ctx, r, -r * 0.16, r * 0.16, r * 0.38, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.52, r * 0.1, ink);
    void reduced;
  } else if (form === 'wizardhat') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.72, r * 0.42);
      c.quadraticCurveTo(-r * 0.46, -r * 0.06, -r * 0.16, -r * 0.86);
      c.quadraticCurveTo(r * 0.22, -r * 0.26, r * 0.72, r * 0.42);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.84, r * 0.3, r * 1.68, r * 0.24, r * 0.12), main, ink, 1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.62, r * 0.04, r * 1.24, r * 0.18, r * 0.08), accent, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.64, r * 0.34), light, ink, 0.95);
    eyes(ctx, r, -r * 0.13, r * 0.13, r * 0.62, r * 0.07, ink);
    smile(ctx, r, 0, r * 0.72, r * 0.09, ink);
    dot(ctx, -r * 0.2, -r * 0.16, r * 0.09, accent);
    dot(ctx, r * 0.16, -r * 0.36, r * 0.07, light);
  } else if (form === 'archmagestaff') {
    ctx.save();
    ctx.rotate(0.18);
    line(ctx, r, (c) => { c.moveTo(-r * 0.2, r * 0.98); c.lineTo(r * 0.12, -r * 0.34); }, ink, 2.4);
    line(ctx, r, (c) => { c.moveTo(-r * 0.2, r * 0.98); c.lineTo(r * 0.12, -r * 0.34); }, main, 1.35);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.12, -r * 0.98], [r * 0.52, -r * 0.56], [r * 0.28, -r * 0.12], [-r * 0.14, -r * 0.42], [-r * 0.04, -r * 0.84]]), accent, ink, 1.05);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.12, -r * 0.82], [r * 0.36, -r * 0.56], [r * 0.24, -r * 0.28], [0, -r * 0.46], [r * 0.04, -r * 0.72]]), light, ink, 0.65);
    eyes(ctx, r, r * 0.08, r * 0.28, -r * 0.58, r * 0.055, ink);
    smile(ctx, r, r * 0.18, -r * 0.44, r * 0.08, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.36, r * 0.4, r * 0.44, r * 0.16, r * 0.06), accent, ink, 0.75);
    ctx.restore();
    dot(ctx, r * 0.68, -r * 0.7, r * 0.1, accent, 0.2);
    dot(ctx, -r * 0.44, -r * 0.2, r * 0.07, light, 0.2);
  } else {
    // eclipseowl (secret)
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.04, r * 0.88), ink, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.04, r * 0.74), main, accent, 0.95);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.46, r * 0.64), light, ink, 1.05);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.48, r * 0.14, r * 0.16, r * 0.46, 0.35), main, ink, 0.9);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.48, r * 0.14, r * 0.16, r * 0.46, -0.35), main, ink, 0.9);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.34, -r * 0.48], [-r * 0.46, -r * 0.88], [-r * 0.1, -r * 0.62]]), main, ink, 0.9);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.34, -r * 0.48], [r * 0.46, -r * 0.88], [r * 0.1, -r * 0.62]]), main, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, -r * 0.22, -r * 0.16, r * 0.22), accent, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, r * 0.22, -r * 0.16, r * 0.22), accent, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, -r * 0.22, -r * 0.16, r * 0.1), ink, ink, 0.3);
    fillShape(ctx, r, (c) => circle(c, r * 0.22, -r * 0.16, r * 0.1), ink, ink, 0.3);
    dot(ctx, -r * 0.26, -r * 0.22, r * 0.035, light);
    dot(ctx, r * 0.18, -r * 0.22, r * 0.035, light);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.04], [r * 0.08, r * 0.04], [0, r * 0.2]]), accent, ink, 0.65);
    line(ctx, r, (c) => { c.arc(-r * 0.62, -r * 0.48, r * 0.18, 0, TAU); c.arc(r * 0.66, -r * 0.38, r * 0.14, 0, TAU); }, accent, 1.05);
    dot(ctx, -r * 0.6, -r * 0.74, r * 0.07, accent);
    dot(ctx, r * 0.64, -r * 0.62, r * 0.06, light);
    dot(ctx, 0, -r * 0.76, r * 0.09, accent);
    void reduced;
    void phase;
  }
}

/* ------------------------------------------------------------------ */
/* Public entry                                                        */
/* ------------------------------------------------------------------ */

export function drawWave5Character(
  ctx: CanvasRenderingContext2D,
  category: Wave5Category | string,
  form: string,
  palette: Palette,
  ink: string,
  radius: number,
  time: number,
  reduced: boolean,
  phase: number,
  options: Wave5DrawOptions = {},
): void {
  const r = Math.max(4, radius);
  const t = reduced ? 0 : time;
  if (!reduced && typeof options.runTime === 'number') {
    const secret = category === 'spellbook' && form === 'eclipseowl';
    drawRun(ctx, palette, r, options.runTime, secret, phase);
  }
  ctx.save();
  const bob = reduced ? 0 : Math.sin(t * 2.2 + phase) * r * 0.045;
  const sway = reduced ? 0 : Math.sin(t * 1.6 + phase) * r * 0.04;
  ctx.translate(sway * 0.5, bob);
  ctx.rotate(sway / Math.max(12, r) * 0.35);
  if (category === 'deep_sea') drawDeepSea(ctx, form, palette, ink, r, reduced, phase);
  else if (category === 'big_top') drawBigTop(ctx, form, palette, ink, r, reduced, phase);
  else if (category === 'robot_lab') drawRobotLab(ctx, form, palette, ink, r, reduced, phase);
  else if (category === 'pirate_crew') drawPirateCrew(ctx, form, palette, ink, r, reduced, phase);
  else if (category === 'frost') drawFrost(ctx, form, palette, ink, r, reduced, phase);
  else if (category === 'dino_park') drawDinoPark(ctx, form, palette, ink, r, reduced, phase);
  else if (category === 'bloom') drawBloom(ctx, form, palette, ink, r, reduced, phase);
  else if (category === 'ghosts') drawGhosts(ctx, form, palette, ink, r, reduced, phase);
  else drawSpellbook(ctx, form, palette, ink, r, reduced, phase);
  ctx.restore();
}
