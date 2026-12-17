/**
 * CRATE WAVE 6: code-drawn character art for the ten new crates.
 *
 * Every shape is Canvas 2D only. No image files, no shadow blur, no additive
 * composites. Colour layers are opaque with soft 20% aura shapes at most, so
 * every skin reads at 48 px and 56 px and in the shop grid at 40 crates.
 * Reduce Motion draws the same layered art as a still.
 */

export type Wave6Category =
  | 'volcano'
  | 'arcade'
  | 'desert'
  | 'knight'
  | 'jungle'
  | 'clock_tower'
  | 'dream'
  | 'puzzle'
  | 'night_market'
  | 'fireworks';

export type Palette = readonly string[];

export interface Wave6DrawOptions {
  runTime?: number;
}

const WAVE6_CATEGORIES: readonly string[] = [
  'volcano',
  'arcade',
  'desert',
  'knight',
  'jungle',
  'clock_tower',
  'dream',
  'puzzle',
  'night_market',
  'fireworks',
];

export function isWave6Category(category: string): category is Wave6Category {
  return WAVE6_CATEGORIES.includes(category);
}

const TAU = Math.PI * 2;
const WHITE = '#ffffff';

function rgbOf(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, k: number): string {
  const ca = rgbOf(a);
  const cb = rgbOf(b);
  const t = Math.max(0, Math.min(1, k));
  const to = (x: number, y: number): string => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${to(ca[0], cb[0])}${to(ca[1], cb[1])}${to(ca[2], cb[2])}`;
}

function stroke(ctx: CanvasRenderingContext2D, r: number, color: string, width = 1): void {
  ctx.lineWidth = Math.max(1.2, r * 0.1 * width);
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function line(ctx: CanvasRenderingContext2D, r: number, path: (c: CanvasRenderingContext2D) => void, color: string, width = 1): void {
  ctx.beginPath();
  path(ctx);
  stroke(ctx, r, color, width);
}

function shape(
  ctx: CanvasRenderingContext2D,
  r: number,
  path: (c: CanvasRenderingContext2D) => void,
  fill: string,
  outline: string,
  width = 1,
): void {
  ctx.beginPath();
  path(ctx);
  ctx.fillStyle = fill;
  ctx.fill();
  stroke(ctx, r, outline, width);
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number): void {
  ctx.moveTo(x + rad, y);
  ctx.arc(x, y, Math.max(0.01, rad), 0, TAU);
}

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number): void {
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

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, fill: string, outline = fill): void {
  ctx.beginPath();
  circle(ctx, x, y, rad);
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline !== fill) stroke(ctx, 8, outline, 0.45);
}

function blob(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, rx: number, ry: number, fill: string, ink: string, width = 1): void {
  shape(ctx, r, (c) => oval(c, x, y, rx, ry), fill, ink, width);
}

function face(
  ctx: CanvasRenderingContext2D,
  r: number,
  x: number,
  y: number,
  size: number,
  ink: string,
  options: { mouth?: boolean; blush?: string; light?: string } = {},
): void {
  for (const dx of [-size, size]) {
    shape(ctx, r, (c) => circle(c, x + dx, y, size * 0.72), ink, ink, 0.35);
    if (options.light) dot(ctx, x + dx - size * 0.22, y - size * 0.24, Math.max(0.6, size * 0.2), options.light);
  }
  if (options.mouth !== false) {
    line(ctx, r, (c) => {
      c.moveTo(x - size * 0.9, y + size * 1.15);
      c.quadraticCurveTo(x, y + size * 1.85, x + size * 0.9, y + size * 1.15);
    }, ink, 0.8);
  }
  if (options.blush) {
    dot(ctx, x - size * 2.2, y + size * 0.7, Math.max(0.8, size * 0.34), options.blush);
    dot(ctx, x + size * 2.2, y + size * 0.7, Math.max(0.8, size * 0.34), options.blush);
  }
}

function gear(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, rad: number, teeth: number, fill: string, ink: string): void {
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * TAU;
    const rr2 = i % 2 === 0 ? rad : rad * 0.78;
    const px = x + Math.cos(a) * rr2;
    const py = y + Math.sin(a) * rr2;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  stroke(ctx, r, ink, 0.9);
  shape(ctx, r, (c) => circle(c, x, y, rad * 0.34), WHITE, ink, 0.6);
}

function puffs(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, rad: number, fill: string, ink: string, count = 3): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU - 0.6;
    shape(ctx, r, (c) => circle(c, x + Math.cos(a) * rad * 0.7, y + Math.sin(a) * rad * 0.5, rad * 0.5), fill, ink, 0.7);
  }
}

/* ------------------------------------------------------------------ */
/* Shared backdrop                                                     */
/* ------------------------------------------------------------------ */

function backdrop(ctx: CanvasRenderingContext2D, r: number, main: string, ink: string): void {
  shape(ctx, r, (c) => circle(c, 0, 0, r * 1.02), mix(main, WHITE, 0.16), ink, 1.05);
  shape(ctx, r, (c) => circle(c, 0, 0, r * 0.86), mix(main, WHITE, 0.3), ink, 0.6);
}

/* ------------------------------------------------------------------ */
/* VOLCANO                                                             */
/* ------------------------------------------------------------------ */

function drawVolcano(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  shape(ctx, r, (c) => poly(c, [[-r * 1.04, r * 0.86], [-r * 0.3, -r * 0.5], [r * 0.3, -r * 0.5], [r * 1.04, r * 0.86]]), main, ink, 1.15);
  shape(ctx, r, (c) => poly(c, [[-r * 0.34, -r * 0.48], [r * 0.34, -r * 0.48], [r * 0.44, -r * 0.68], [-r * 0.44, -r * 0.68]]), accent, ink, 0.9);
  line(ctx, r, (c) => {
    c.moveTo(-r * 0.2, -r * 0.64);
    c.quadraticCurveTo(-r * 0.44, -r * 0.1, -r * 0.56, r * 0.84);
    c.moveTo(r * 0.22, -r * 0.64);
    c.quadraticCurveTo(r * 0.4, 0, r * 0.58, r * 0.84);
  }, accent, 1.2);
  if (form === 'magmalamp') {
    shape(ctx, r, (c) => rr(c, -r * 0.42, -r * 0.34, r * 0.84, r * 0.92, r * 0.18), accent, ink, 1.1);
    shape(ctx, r, (c) => rr(c, -r * 0.5, r * 0.5, r * 1.0, r * 0.18, r * 0.08), light, ink, 0.9);
    shape(ctx, r, (c) => rr(c, -r * 0.32, -r * 0.58, r * 0.64, r * 0.2, r * 0.08), light, ink, 0.9);
    line(ctx, r, (c) => { c.arc(0, -r * 0.74, r * 0.24, Math.PI, TAU); }, ink, 1.2);
    blob(ctx, r, 0, -r * 0.02, r * 0.22, r * 0.3, '#ffd166', ink, 0.7);
    face(ctx, r, 0, r * 0.02, r * 0.085, ink, { light: WHITE });
  } else if (form === 'ashpuff') {
    puffs(ctx, r, 0, -r * 0.28, r * 0.56, main, ink, 4);
    blob(ctx, r, 0, -r * 0.26, r * 0.46, r * 0.4, mix(main, light, 0.35), ink, 1.05);
    face(ctx, r, 0, -r * 0.24, r * 0.1, ink, { light: WHITE, blush: accent });
  } else if (form === 'steamvent') {
    shape(ctx, r, (c) => rr(c, -r * 0.44, -r * 0.2, r * 0.88, r * 0.34, r * 0.1), accent, ink, 0.9);
    for (let i = -1; i <= 1; i++) {
      line(ctx, r, (c) => {
        c.moveTo(i * r * 0.24, -r * 0.26);
        c.quadraticCurveTo(i * r * 0.36 + r * 0.16, -r * 0.62, i * r * 0.18, -r * 0.96);
      }, light, 1.5);
    }
    puffs(ctx, r, 0, -r * 0.86, r * 0.3, WHITE, ink, 3);
  } else if (form === 'firegem') {
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.86], [r * 0.5, -r * 0.22], [r * 0.3, r * 0.5], [-r * 0.3, r * 0.5], [-r * 0.5, -r * 0.22]]), accent, ink, 1.1);
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.86], [r * 0.16, -r * 0.2], [0, r * 0.5], [-r * 0.16, -r * 0.2]]), light, ink, 0.55);
    dot(ctx, -r * 0.22, -r * 0.18, r * 0.07, WHITE);
    shape(ctx, r, (c) => star(c, r * 0.52, -r * 0.56, r * 0.2, r * 0.08, 4, 0.3), '#ffd166', ink, 0.5);
  } else if (form === 'rockheap') {
    shape(ctx, r, (c) => circle(c, -r * 0.5, r * 0.26, r * 0.34), mix(main, ink, 0.12), ink, 1);
    shape(ctx, r, (c) => circle(c, r * 0.46, r * 0.3, r * 0.38), mix(main, ink, 0.2), ink, 1);
    shape(ctx, r, (c) => circle(c, 0, r * 0.02, r * 0.4), main, ink, 1);
    shape(ctx, r, (c) => circle(c, 0, -r * 0.42, r * 0.3), mix(main, light, 0.28), ink, 1);
    face(ctx, r, 0, r * 0.02, r * 0.1, ink, { light: WHITE });
  } else if (form === 'lavaflow') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.86, r * 0.42);
      c.quadraticCurveTo(-r * 0.36, -r * 0.3, r * 0.1, r * 0.18);
      c.quadraticCurveTo(r * 0.5, r * 0.52, r * 0.88, -r * 0.12);
      c.lineTo(r * 0.82, r * 0.44);
      c.quadraticCurveTo(r * 0.36, r * 0.9, -r * 0.1, r * 0.56);
      c.quadraticCurveTo(-r * 0.56, r * 0.28, -r * 0.86, r * 0.42);
      c.closePath();
    }, accent, ink, 1.1);
    blob(ctx, r, -r * 0.2, r * 0.34, r * 0.18, r * 0.11, light, ink, 0.6);
    blob(ctx, r, r * 0.3, r * 0.42, r * 0.2, r * 0.08, '#ffd166', ink, 0.6);
    face(ctx, r, 0, -r * 0.12, r * 0.09, ink, { light: WHITE });
  } else if (form === 'emberspark') {
    shape(ctx, r, (c) => star(c, 0, -r * 0.12, r * 0.62, r * 0.26, 9, 0.2), accent, ink, 1);
    shape(ctx, r, (c) => star(c, 0, -r * 0.12, r * 0.34, r * 0.16, 5, -0.3), '#ffd166', ink, 0.6);
    for (let i = 0; i < 3; i++) dot(ctx, -r * 0.6 + i * r * 0.6, r * 0.58 + (i % 2) * r * 0.16, r * 0.07, light, ink);
    face(ctx, r, 0, -r * 0.12, r * 0.065, ink, { light: WHITE });
  } else if (form === 'blackglass') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.16, -r * 0.9], [r * 0.44, -r * 0.28], [r * 0.3, r * 0.64], [-r * 0.32, r * 0.46], [-r * 0.54, -r * 0.32]]), '#2a1b2e', ink, 1.25);
    shape(ctx, r, (c) => poly(c, [[-r * 0.14, -r * 0.7], [r * 0.18, -r * 0.26], [r * 0.04, r * 0.32], [-r * 0.2, r * 0.16]]), '#51405c', ink, 0.5);
    line(ctx, r, (c) => { c.moveTo(-r * 0.44, -r * 0.28); c.lineTo(r * 0.3, -r * 0.32); }, accent, 1.4);
    dot(ctx, r * 0.34, -r * 0.46, r * 0.08, '#ffd166');
  } else if (form === 'calderaking') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.64, r * 0.5], [0, -r * 0.18], [r * 0.64, r * 0.5], [0, r * 0.8]]), light, ink, 1);
    blob(ctx, r, 0, -r * 0.2, r * 0.46, r * 0.42, accent, ink, 1.1);
    shape(ctx, r, (c) => poly(c, [[-r * 0.42, -r * 0.5], [-r * 0.52, -r * 1.02], [-r * 0.2, -r * 0.76], [0, -r * 1.14], [r * 0.2, -r * 0.76], [r * 0.52, -r * 1.02], [r * 0.42, -r * 0.5]]), '#ffd166', ink, 0.9);
    face(ctx, r, 0, -r * 0.18, r * 0.1, ink, { light: WHITE });
  } else {
    shape(ctx, r, (c) => rr(c, -r * 0.62, -r * 0.4, r * 1.24, r * 1.14, r * 0.26), mix(main, ink, 0.15), ink, 1.3);
    shape(ctx, r, (c) => poly(c, [[-r * 0.4, -r * 0.36], [0, -r * 0.86], [r * 0.4, -r * 0.36]]), accent, ink, 1);
    blob(ctx, r, 0, -r * 0.08, r * 0.36, r * 0.32, accent, ink, 0.9);
    for (const side of [-1, 1]) {
      shape(ctx, r, (c) => poly(c, [[side * r * 0.36, -r * 0.2], [side * r * 0.86, -r * 0.62], [side * r * 0.66, r * 0.08]]), light, ink, 0.85);
      blob(ctx, r, side * r * 0.68, r * 0.5, r * 0.22, r * 0.3, main, ink, 0.9);
    }
    face(ctx, r, 0, -r * 0.08, r * 0.11, WHITE, { mouth: false });
    shape(ctx, r, (c) => rr(c, -r * 0.2, r * 0.06, r * 0.4, r * 0.16, r * 0.05), '#ffd166', ink, 0.7);
  }
}

/* ------------------------------------------------------------------ */
/* ARCADE                                                              */
/* ------------------------------------------------------------------ */

function drawArcade(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  backdrop(ctx, r, main, ink);
  if (form === 'pixelheart') {
    const cells: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1], [-1, 2], [0, 2], [1, 2], [0, 3]];
    for (const [x, y] of cells) {
      shape(ctx, r, (c) => rr(c, (x - 0.42) * r * 0.42, (y - 0.5) * r * 0.42, r * 0.36, r * 0.36, r * 0.04), main, ink, 0.55);
    }
    shape(ctx, r, (c) => rr(c, -r * 0.42, -r * 0.42, r * 0.2, r * 0.2, r * 0.04), light, ink, 0.4);
    dot(ctx, r * 0.2, r * 0.1, r * 0.06, WHITE);
  } else if (form === 'coinslot') {
    shape(ctx, r, (c) => rr(c, -r * 0.68, -r * 0.78, r * 1.36, r * 1.56, r * 0.2), main, ink, 1.2);
    shape(ctx, r, (c) => rr(c, -r * 0.26, -r * 0.46, r * 0.52, r * 0.8, r * 0.08), '#2a1b44', ink, 0.8);
    shape(ctx, r, (c) => rr(c, -r * 0.09, -r * 0.5, r * 0.18, r * 0.6, r * 0.05), accent, ink, 0.7);
    shape(ctx, r, (c) => circle(c, r * 0.48, -r * 0.46, r * 0.19), accent, ink, 0.8);
    line(ctx, r, (c) => { c.moveTo(r * 0.4, -r * 0.46); c.lineTo(r * 0.56, -r * 0.46); }, ink, 0.55);
    face(ctx, r, 0, r * 0.22, r * 0.075, ink, { light: WHITE });
    for (const side of [-1, 1]) dot(ctx, side * r * 0.48, r * 0.56, r * 0.06, light, ink);
  } else if (form === 'joystick') {
    shape(ctx, r, (c) => rr(c, -r * 0.7, r * 0.26, r * 1.4, r * 0.42, r * 0.16), main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.16, -r * 0.34, r * 0.32, r * 0.78, r * 0.12), mix(main, light, 0.3), ink, 1);
    shape(ctx, r, (c) => circle(c, 0, -r * 0.48, r * 0.38), accent, ink, 1.1);
    shape(ctx, r, (c) => oval(c, -r * 0.12, -r * 0.6, r * 0.12, r * 0.08, -0.5), light, ink, 0.4);
    for (const side of [-1, 1]) shape(ctx, r, (c) => rr(c, side * r * 0.44 - r * 0.14, r * 0.36, r * 0.28, r * 0.12, r * 0.05), accent, ink, 0.7);
  } else if (form === 'highscore') {
    shape(ctx, r, (c) => rr(c, -r * 0.76, -r * 0.6, r * 1.52, r * 0.94, r * 0.14), main, ink, 1.2);
    shape(ctx, r, (c) => rr(c, -r * 0.62, -r * 0.44, r * 1.24, r * 0.6, r * 0.08), '#2a1b44', ink, 0.8);
    for (let i = 0; i < 3; i++) {
      shape(ctx, r, (c) => rr(c, -r * 0.46 + i * r * 0.36, -r * 0.28, r * 0.18, r * 0.4, r * 0.04), i === 1 ? accent : light, ink, 0.5);
    }
    shape(ctx, r, (c) => star(c, 0, -r * 0.68, r * 0.28, r * 0.12, 5), accent, ink, 0.7);
    for (let i = 0; i < 4; i++) dot(ctx, -r * 0.5 + i * r * 0.34, r * 0.54, r * 0.075, i % 2 ? accent : light, ink);
  } else if (form === 'clawprize') {
    shape(ctx, r, (c) => rr(c, -r * 0.78, -r * 0.72, r * 1.56, r * 0.34, r * 0.1), accent, ink, 1);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.4); c.lineTo(0, -r * 0.06); }, ink, 1.4);
    for (const side of [-1, 1]) {
      line(ctx, r, (c) => { c.moveTo(0, -r * 0.08); c.quadraticCurveTo(side * r * 0.48, r * 0.06, side * r * 0.36, r * 0.42); }, ink, 1.3);
    }
    blob(ctx, r, 0, r * 0.34, r * 0.4, r * 0.34, main, ink, 1);
    face(ctx, r, 0, r * 0.34, r * 0.09, ink, { light: WHITE, blush: accent });
  } else if (form === 'neontoken') {
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.66), accent, ink, 1.2);
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), main, ink, 0.8);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.26, -r * 0.24);
      c.lineTo(r * 0.06, -r * 0.04);
      c.lineTo(-r * 0.08, r * 0.12);
      c.lineTo(r * 0.26, r * 0.3);
    }, light, 1.5);
    shape(ctx, r, (c) => star(c, 0, 0, r * 0.2, r * 0.09, 4), '#ffd166', ink, 0.5);
    for (let i = 0; i < 4; i++) dot(ctx, Math.cos(i * 1.57 + 0.4) * r * 0.8, Math.sin(i * 1.57 + 0.4) * r * 0.8, r * 0.055, light, ink);
  } else if (form === 'pixelcat') {
    for (let x = -2; x <= 2; x++) {
      for (let y = -1; y <= 2; y++) {
        if (Math.abs(x) + Math.abs(y) === 4) continue;
        shape(ctx, r, (c) => rr(c, (x - 0.42) * r * 0.32, (y - 0.4) * r * 0.32, r * 0.27, r * 0.27, r * 0.03), main, ink, 0.45);
      }
    }
    for (const side of [-1, 1]) {
      shape(ctx, r, (c) => poly(c, [[side * r * 0.44, -r * 0.22], [side * r * 0.66, -r * 0.78], [side * r * 0.16, -r * 0.44]]), accent, ink, 0.8);
      dot(ctx, side * r * 0.24, -r * 0.04, r * 0.07, ink);
    }
    shape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.14], [r * 0.08, r * 0.14], [0, r * 0.26]]), accent, ink, 0.5);
  } else if (form === 'bosssprite') {
    for (let x = -2; x <= 2; x++) {
      for (let y = -1; y <= 1; y++) {
        if ((x + y) % 2 === 0) shape(ctx, r, (c) => rr(c, (x - 0.45) * r * 0.34, (y + 0.1) * r * 0.34, r * 0.3, r * 0.3, r * 0.03), main, ink, 0.5);
      }
    }
    for (const side of [-1, 1]) {
      shape(ctx, r, (c) => rr(c, side * r * 0.36 - r * 0.14, r * 0.1, r * 0.28, r * 0.46, r * 0.05), accent, ink, 0.7);
      dot(ctx, side * r * 0.2, -r * 0.02, r * 0.07, light);
    }
    shape(ctx, r, (c) => poly(c, [[-r * 0.4, -r * 0.46], [-r * 0.5, -r * 0.86], [-r * 0.14, -r * 0.62], [0, -r * 0.94], [r * 0.14, -r * 0.62], [r * 0.5, -r * 0.86], [r * 0.4, -r * 0.46]]), '#ffd166', ink, 0.85);
  } else if (form === 'gamechamp') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.5, -r * 0.42], [r * 0.5, -r * 0.42], [r * 0.34, r * 0.2], [0, r * 0.46], [-r * 0.34, r * 0.2]]), accent, ink, 1.2);
    for (const side of [-1, 1]) {
      line(ctx, r, (c) => { c.arc(side * r * 0.58, -r * 0.22, r * 0.24, side > 0 ? -1.2 : 1.9, side > 0 ? 1.2 : 4.4); }, ink, 1.2);
    }
    shape(ctx, r, (c) => rr(c, -r * 0.16, r * 0.42, r * 0.32, r * 0.36, r * 0.06), main, ink, 0.9);
    shape(ctx, r, (c) => rr(c, -r * 0.46, r * 0.72, r * 0.92, r * 0.26, r * 0.08), ink, ink, 0.7);
    shape(ctx, r, (c) => star(c, 0, -r * 0.08, r * 0.26, r * 0.11, 5), light, ink, 0.65);
    face(ctx, r, 0, -r * 0.04, r * 0.08, ink, { mouth: false });
  } else {
    blob(ctx, r, 0, r * 0.06, r * 0.52, r * 0.58, main, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[-r * 0.42, -r * 0.26], [-r * 0.62, -r * 0.78], [-r * 0.18, -r * 0.56], [0, -r * 0.9], [r * 0.18, -r * 0.56], [r * 0.62, -r * 0.78], [r * 0.42, -r * 0.26]]), accent, ink, 0.95);
    face(ctx, r, 0, 0, r * 0.105, ink, { light: WHITE });
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.moveTo(-r * 0.92 + i * r * 0.08, (-0.2 + i * 0.3) * r); c.lineTo(-r * 0.46, (-0.28 + i * 0.3) * r); }, accent, 1.2);
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.moveTo(r * 0.92 - i * r * 0.08, (-0.2 + i * 0.3) * r); c.lineTo(r * 0.46, (-0.28 + i * 0.3) * r); }, accent, 1.2);
    shape(ctx, r, (c) => rr(c, -r * 0.38, r * 0.66, r * 0.3, r * 0.2, r * 0.08), light, ink, 0.7);
    shape(ctx, r, (c) => rr(c, r * 0.08, r * 0.66, r * 0.3, r * 0.2, r * 0.08), light, ink, 0.7);
  }
}

/* ------------------------------------------------------------------ */
/* DESERT                                                              */
/* ------------------------------------------------------------------ */

function drawDesert(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  shape(ctx, r, (c) => oval(c, 0, r * 0.66, r * 1.02, r * 0.34), main, ink, 1);
  shape(ctx, r, (c) => circle(c, r * 0.5, -r * 0.5, r * 0.3), accent, ink, 1);
  for (let i = 0; i < 6; i++) {
    const a = -0.9 + i * 0.36;
    line(ctx, r, (c) => { c.moveTo(r * 0.5 + Math.cos(a) * r * 0.38, -r * 0.5 + Math.sin(a) * r * 0.38); c.lineTo(r * 0.5 + Math.cos(a) * r * 0.52, -r * 0.5 + Math.sin(a) * r * 0.52); }, accent, 1.2);
  }
  if (form === 'sandcastle') {
    shape(ctx, r, (c) => rr(c, -r * 0.62, -r * 0.14, r * 1.24, r * 0.72, r * 0.06), light, ink, 1.05);
    for (const x of [-0.62, -0.2, 0.2, 0.62]) shape(ctx, r, (c) => rr(c, x * r - r * 0.14, -r * 0.42, r * 0.28, r * 0.34, r * 0.04), light, ink, 0.85);
    shape(ctx, r, (c) => rr(c, -r * 0.18, r * 0.16, r * 0.36, r * 0.42, r * 0.1), accent, ink, 0.85);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.42); c.lineTo(0, -r * 0.8); }, ink, 1);
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.8], [r * 0.3, -r * 0.68], [0, -r * 0.54]]), accent, ink, 0.7);
  } else if (form === 'cactuspal') {
    shape(ctx, r, (c) => rr(c, -r * 0.26, -r * 0.6, r * 0.52, r * 1.06, r * 0.24), main, ink, 1.1);
    shape(ctx, r, (c) => rr(c, -r * 0.64, -r * 0.24, r * 0.28, r * 0.58, r * 0.14), mix(main, ink, 0.12), ink, 0.95);
    shape(ctx, r, (c) => rr(c, r * 0.36, -r * 0.1, r * 0.28, r * 0.5, r * 0.14), mix(main, ink, 0.12), ink, 0.95);
    shape(ctx, r, (c) => rr(c, -r * 0.38, r * 0.48, r * 0.76, r * 0.24, r * 0.08), accent, ink, 0.85);
    face(ctx, r, 0, -r * 0.14, r * 0.09, ink, { light: WHITE, blush: accent });
    shape(ctx, r, (c) => circle(c, 0, -r * 0.66, r * 0.13), accent, ink, 0.75);
  } else if (form === 'camelhump') {
    blob(ctx, r, 0, r * 0.1, r * 0.7, r * 0.42, main, ink, 1.1);
    blob(ctx, r, -r * 0.2, -r * 0.22, r * 0.36, r * 0.38, main, ink, 1);
    blob(ctx, r, r * 0.28, -r * 0.14, r * 0.3, r * 0.3, mix(main, light, 0.2), ink, 1);
    shape(ctx, r, (c) => rr(c, r * 0.46, -r * 0.56, r * 0.32, r * 0.62, r * 0.14), main, ink, 1);
    face(ctx, r, r * 0.64, -r * 0.38, r * 0.065, ink, { light: WHITE });
    for (const x of [-0.4, 0.1, 0.46]) shape(ctx, r, (c) => rr(c, x * r - r * 0.08, r * 0.42, r * 0.16, r * 0.42, r * 0.06), mix(main, ink, 0.2), ink, 0.8);
    line(ctx, r, (c) => { c.moveTo(-r * 0.62, 0); c.quadraticCurveTo(-r * 0.86, -r * 0.1, -r * 0.78, r * 0.2); }, ink, 1.1);
  } else if (form === 'sunvisor') {
    shape(ctx, r, (c) => circle(c, 0, -r * 0.1, r * 0.56), accent, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.54, -r * 0.28, r * 1.08, r * 0.28, r * 0.1), ink, ink, 0.8);
    shape(ctx, r, (c) => oval(c, 0, -r * 0.15, r * 0.44, r * 0.14, 0), light, ink, 0.6);
    face(ctx, r, 0, r * 0.14, r * 0.09, ink, { light: WHITE });
    for (let i = 0; i < 5; i++) {
      const a = -2.4 + i * 0.36;
      line(ctx, r, (c) => { c.moveTo(Math.cos(a) * r * 0.66, -r * 0.1 + Math.sin(a) * r * 0.66); c.lineTo(Math.cos(a) * r * 0.84, -r * 0.1 + Math.sin(a) * r * 0.84); }, accent, 1.2);
    }
  } else if (form === 'dunewave') {
    for (let i = 0; i < 3; i++) {
      shape(ctx, r, (c) => {
        c.moveTo(-r * 1.02, r * (0.56 - i * 0.32));
        c.quadraticCurveTo(-r * 0.3, -r * (0.5 - i * 0.2), r * 0.12, r * (0.12 - i * 0.3));
        c.quadraticCurveTo(r * 0.62, r * (0.46 - i * 0.34), r * 1.02, r * (0.02 - i * 0.3));
        c.lineTo(r * 1.02, r * 0.9);
        c.lineTo(-r * 1.02, r * 0.9);
        c.closePath();
      }, i === 1 ? mix(main, light, 0.3) : main, ink, 0.9);
    }
    face(ctx, r, r * 0.3, -r * 0.12, r * 0.07, ink, { light: WHITE });
  } else if (form === 'scarabshell') {
    blob(ctx, r, 0, r * 0.06, r * 0.54, r * 0.66, main, ink, 1.2);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.56); c.lineTo(0, r * 0.66); }, ink, 0.9);
    for (let i = -1; i <= 1; i++) {
      line(ctx, r, (c) => { c.moveTo(0, (i * 0.2 + 0.1) * r); c.lineTo(r * 0.48, (i * 0.26 + 0.04) * r); }, ink, 0.7);
      line(ctx, r, (c) => { c.moveTo(0, (i * 0.2 + 0.1) * r); c.lineTo(-r * 0.48, (i * 0.26 + 0.04) * r); }, ink, 0.7);
    }
    blob(ctx, r, 0, -r * 0.56, r * 0.3, r * 0.24, accent, ink, 0.95);
    for (const side of [-1, 1]) {
      line(ctx, r, (c) => { c.moveTo(side * r * 0.26, -r * 0.64); c.lineTo(side * r * 0.5, -r * 0.9); }, ink, 1);
      line(ctx, r, (c) => { c.moveTo(side * r * 0.52, r * 0.16); c.lineTo(side * r * 0.86, r * 0.3); }, ink, 1);
      line(ctx, r, (c) => { c.moveTo(side * r * 0.5, r * 0.44); c.lineTo(side * r * 0.8, r * 0.68); }, ink, 1);
    }
  } else if (form === 'oasispalm') {
    shape(ctx, r, (c) => oval(c, 0, r * 0.66, r * 0.9, r * 0.24), accent, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(-r * 0.1, r * 0.58); c.quadraticCurveTo(-r * 0.24, -r * 0.1, r * 0.06, -r * 0.56); }, ink, 1.8);
    for (let i = 0; i < 5; i++) {
      const a = -2.2 + i * 0.62;
      shape(ctx, r, (c) => {
        c.moveTo(r * 0.06, -r * 0.58);
        c.quadraticCurveTo(r * 0.06 + Math.cos(a) * r * 0.7, -r * 0.58 + Math.sin(a) * r * 0.56, r * 0.06 + Math.cos(a) * r * 0.96, -r * 0.58 + Math.sin(a) * r * 0.56);
        c.quadraticCurveTo(r * 0.06 + Math.cos(a) * r * 0.48, -r * 0.58 + Math.sin(a) * r * 0.2 + r * 0.1, r * 0.06, -r * 0.58);
        c.closePath();
      }, i % 2 === 0 ? main : mix(main, light, 0.25), ink, 0.8);
    }
    dot(ctx, r * 0.04, -r * 0.52, r * 0.13, accent, ink);
  } else if (form === 'miragegate') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.62, r * 0.68);
      c.lineTo(-r * 0.62, -r * 0.26);
      c.quadraticCurveTo(0, -r * 0.98, r * 0.62, -r * 0.26);
      c.lineTo(r * 0.62, r * 0.68);
      c.lineTo(r * 0.3, r * 0.68);
      c.lineTo(r * 0.3, -r * 0.12);
      c.quadraticCurveTo(0, -r * 0.5, -r * 0.3, -r * 0.12);
      c.lineTo(-r * 0.3, r * 0.68);
      c.closePath();
    }, main, ink, 1.15);
    shape(ctx, r, (c) => oval(c, 0, r * 0.34, r * 0.28, r * 0.34), accent, ink, 0.8);
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.moveTo(-r * 0.46 + i * r * 0.4, r * 0.04); c.quadraticCurveTo(-r * 0.3 + i * r * 0.4, -r * 0.04, -r * 0.18 + i * r * 0.4, r * 0.04); }, light, 0.8);
    dot(ctx, 0, -r * 0.68, r * 0.08, light, ink);
  } else if (form === 'pharaohmask') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.7, -r * 0.6], [r * 0.7, -r * 0.6], [r * 0.48, r * 0.72], [-r * 0.48, r * 0.72]]), accent, ink, 1.15);
    for (let i = -2; i <= 2; i++) {
      line(ctx, r, (c) => { c.moveTo(i * r * 0.2, -r * 0.56); c.lineTo(i * r * 0.14, r * 0.68); }, ink, 0.55);
    }
    shape(ctx, r, (c) => oval(c, 0, -r * 0.06, r * 0.32, r * 0.44), main, ink, 1);
    for (const side of [-1, 1]) {
      line(ctx, r, (c) => { c.moveTo(side * r * 0.06, -r * 0.1); c.lineTo(side * r * 0.24, -r * 0.2); c.lineTo(side * r * 0.26, -r * 0.04); }, ink, 1.2);
    }
    shape(ctx, r, (c) => rr(c, -r * 0.12, r * 0.2, r * 0.24, r * 0.1, r * 0.04), ink, ink, 0.5);
    line(ctx, r, (c) => { c.moveTo(-r * 0.1, r * 0.46); c.quadraticCurveTo(0, r * 0.56, r * 0.1, r * 0.46); }, ink, 0.8);
  } else {
    for (let i = 0; i < 4; i++) {
      shape(ctx, r, (c) => circle(c, Math.cos(i * 1.4 - 1.2) * r * 0.42, r * 0.12 + Math.sin(i * 1.4 - 1.2) * r * 0.3, r * (0.4 - i * 0.03)), i % 2 === 0 ? main : accent, ink, 1);
    }
    blob(ctx, r, 0, -r * 0.48, r * 0.44, r * 0.34, accent, ink, 1.1);
    for (const side of [-1, 1]) {
      line(ctx, r, (c) => { c.moveTo(side * r * 0.16, -r * 0.54); c.quadraticCurveTo(side * r * 0.5, -r * 0.86, side * r * 0.56, -r * 0.5); }, ink, 1.2);
      dot(ctx, side * r * 0.18, -r * 0.52, r * 0.065, ink);
    }
    line(ctx, r, (c) => { c.moveTo(-r * 0.14, -r * 0.38); c.quadraticCurveTo(0, -r * 0.26, r * 0.14, -r * 0.38); }, ink, 0.9);
    shape(ctx, r, (c) => star(c, 0, -r * 0.92, r * 0.18, r * 0.08, 6), light, ink, 0.6);
  }
}

/* ------------------------------------------------------------------ */
/* KNIGHT                                                              */
/* ------------------------------------------------------------------ */

function drawKnight(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  backdrop(ctx, r, main, ink);
  if (form === 'tinshield') {
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.66), accent, ink, 1.25);
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), light, ink, 0.85);
    for (let i = 0; i < 6; i++) dot(ctx, Math.cos(i * 1.047) * r * 0.56, Math.sin(i * 1.047) * r * 0.56, r * 0.055, main, ink);
    shape(ctx, r, (c) => star(c, 0, 0, r * 0.26, r * 0.12, 4), main, ink, 0.65);
  } else if (form === 'plumehelm') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.56, r * 0.2);
      c.quadraticCurveTo(-r * 0.6, -r * 0.66, 0, -r * 0.72);
      c.quadraticCurveTo(r * 0.6, -r * 0.66, r * 0.56, r * 0.2);
      c.lineTo(r * 0.38, r * 0.2);
      c.lineTo(r * 0.3, r * 0.66);
      c.lineTo(-r * 0.3, r * 0.66);
      c.lineTo(-r * 0.38, r * 0.2);
      c.closePath();
    }, main, ink, 1.2);
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.12, -r * 0.68);
      c.quadraticCurveTo(-r * 0.56, -r * 1.18, -r * 0.7, -r * 0.66);
      c.quadraticCurveTo(-r * 0.4, -r * 0.78, -r * 0.04, -r * 0.54);
      c.closePath();
    }, accent, ink, 0.95);
    shape(ctx, r, (c) => rr(c, -r * 0.36, -r * 0.18, r * 0.72, r * 0.2, r * 0.08), ink, ink, 0.8);
    for (const side of [-1, 1]) dot(ctx, side * r * 0.18, -r * 0.08, r * 0.045, light);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.08); c.lineTo(0, r * 0.34); }, ink, 0.9);
  } else if (form === 'metalglove') {
    shape(ctx, r, (c) => rr(c, -r * 0.5, -r * 0.1, r * 1.0, r * 0.9, r * 0.2), main, ink, 1.2);
    for (let i = 0; i < 4; i++) shape(ctx, r, (c) => rr(c, (-0.44 + i * 0.24) * r, -r * 0.62, r * 0.2, r * 0.56, r * 0.09), i === 0 ? accent : mix(main, light, 0.3), ink, 0.95);
    shape(ctx, r, (c) => rr(c, -r * 0.68, -r * 0.02, r * 0.28, r * 0.5, r * 0.14), accent, ink, 0.95);
    shape(ctx, r, (c) => rr(c, -r * 0.44, r * 0.62, r * 0.88, r * 0.24, r * 0.08), accent, ink, 0.9);
    for (let i = 0; i < 3; i++) dot(ctx, -r * 0.22 + i * r * 0.22, r * 0.74, r * 0.055, ink);
  } else if (form === 'crossvisor') {
    shape(ctx, r, (c) => rr(c, -r * 0.6, -r * 0.66, r * 1.2, r * 1.26, r * 0.34), main, ink, 1.25);
    shape(ctx, r, (c) => rr(c, -r * 0.42, -r * 0.2, r * 0.84, r * 0.24, r * 0.06), ink, ink, 0.8);
    shape(ctx, r, (c) => rr(c, -r * 0.1, -r * 0.48, r * 0.2, r * 0.62, r * 0.06), ink, ink, 0.8);
    shape(ctx, r, (c) => rr(c, -r * 0.06, -r * 0.16, r * 0.12, r * 0.18, r * 0.04), accent, ink, 0.6);
    shape(ctx, r, (c) => rr(c, -r * 0.12, -r * 0.38, r * 0.24, r * 0.1, r * 0.04), accent, ink, 0.6);
    shape(ctx, r, (c) => rr(c, -r * 0.3, r * 0.34, r * 0.6, r * 0.12, r * 0.05), accent, ink, 0.6);
  } else if (form === 'shortsword') {
    ctx.save();
    ctx.rotate(0.2);
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.94], [r * 0.2, -r * 0.62], [r * 0.18, r * 0.26], [-r * 0.18, r * 0.26], [-r * 0.2, -r * 0.62]]), light, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.84); c.lineTo(0, r * 0.22); }, accent, 0.9);
    shape(ctx, r, (c) => rr(c, -r * 0.42, r * 0.24, r * 0.84, r * 0.2, r * 0.08), accent, ink, 0.95);
    shape(ctx, r, (c) => rr(c, -r * 0.1, r * 0.42, r * 0.2, r * 0.42, r * 0.08), main, ink, 0.9);
    shape(ctx, r, (c) => circle(c, 0, r * 0.88, r * 0.16), accent, ink, 0.85);
    shape(ctx, r, (c) => star(c, -r * 0.56, -r * 0.48, r * 0.16, r * 0.07, 4), accent, ink, 0.55);
    ctx.restore();
  } else if (form === 'ponyhelm') {
    blob(ctx, r, 0, r * 0.04, r * 0.54, r * 0.5, main, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[-r * 0.56, -r * 0.18], [-r * 0.8, -r * 0.72], [-r * 0.28, -r * 0.38]]), accent, ink, 0.9);
    shape(ctx, r, (c) => poly(c, [[r * 0.56, -r * 0.18], [r * 0.8, -r * 0.72], [r * 0.28, -r * 0.38]]), accent, ink, 0.9);
    shape(ctx, r, (c) => rr(c, -r * 0.56, -r * 0.4, r * 1.12, r * 0.3, r * 0.1), light, ink, 0.9);
    shape(ctx, r, (c) => rr(c, -r * 0.24, -r * 0.12, r * 0.48, r * 0.16, r * 0.07), ink, ink, 0.7);
    shape(ctx, r, (c) => rr(c, -r * 0.42, -r * 0.04, r * 0.84, r * 0.14, r * 0.06), ink, ink, 0.7);
    blob(ctx, r, 0, r * 0.34, r * 0.3, r * 0.2, light, ink, 0.85);
    for (const side of [-1, 1]) dot(ctx, side * r * 0.12, r * 0.32, r * 0.055, ink);
    face(ctx, r, 0, r * 0.06, r * 0.07, ink, { light: WHITE, mouth: false });
  } else if (form === 'heraldflag') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.56, r * 0.92); c.lineTo(-r * 0.56, -r * 0.96); }, ink, 1.8);
    shape(ctx, r, (c) => poly(c, [[-r * 0.54, -r * 0.86], [r * 0.72, -r * 0.7], [r * 0.42, -r * 0.34], [r * 0.72, r * 0.04], [-r * 0.54, -r * 0.06]]), main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.54, -r * 0.5, r * 0.36, r * 0.14, r * 0.05), accent, ink, 0.65);
    shape(ctx, r, (c) => rr(c, -r * 0.54, -r * 0.26, r * 0.36, r * 0.14, r * 0.05), accent, ink, 0.65);
    shape(ctx, r, (c) => star(c, r * 0.08, -r * 0.42, r * 0.24, r * 0.11, 5), light, ink, 0.7);
    dot(ctx, -r * 0.56, -r * 0.98, r * 0.12, accent, ink);
  } else if (form === 'towershield') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.56, -r * 0.78);
      c.lineTo(r * 0.56, -r * 0.78);
      c.lineTo(r * 0.56, r * 0.16);
      c.quadraticCurveTo(0, r * 0.96, -r * 0.56, r * 0.16);
      c.closePath();
    }, main, ink, 1.25);
    shape(ctx, r, (c) => rr(c, -r * 0.4, -r * 0.58, r * 0.8, r * 0.44, r * 0.08), light, ink, 0.8);
    shape(ctx, r, (c) => star(c, 0, r * 0.04, r * 0.24, r * 0.11, 4), accent, ink, 0.65);
    for (const x of [-0.36, 0, 0.36]) shape(ctx, r, (c) => rr(c, x * r - r * 0.09, r * 0.34, r * 0.18, r * 0.18, r * 0.04), mix(main, ink, 0.2), ink, 0.65);
  } else if (form === 'royalguard') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.42, -r * 0.1], [-r * 0.84, r * 0.8], [r * 0.84, r * 0.8], [r * 0.42, -r * 0.1]]), main, ink, 1.1);
    line(ctx, r, (c) => { c.moveTo(r * 0.72, r * 0.9); c.lineTo(r * 0.72, -r * 0.94); }, ink, 1.8);
    shape(ctx, r, (c) => poly(c, [[r * 0.72, -r * 0.94], [r * 1.02, -r * 0.66], [r * 0.72, -r * 0.36], [r * 0.42, -r * 0.66]]), accent, ink, 0.9);
    blob(ctx, r, 0, -r * 0.36, r * 0.4, r * 0.38, light, ink, 1.05);
    shape(ctx, r, (c) => rr(c, -r * 0.4, -r * 0.42, r * 0.8, r * 0.18, r * 0.06), accent, ink, 0.75);
    shape(ctx, r, (c) => poly(c, [[-r * 0.26, -r * 0.34], [-r * 0.34, -r * 0.84], [-r * 0.1, -r * 0.58], [0, -r * 0.9], [r * 0.1, -r * 0.58], [r * 0.34, -r * 0.84], [r * 0.26, -r * 0.34]]), light, ink, 0.75);
    face(ctx, r, 0, -r * 0.2, r * 0.08, ink, { mouth: false, light: WHITE });
  } else {
    blob(ctx, r, 0, r * 0.12, r * 0.62, r * 0.5, accent, ink, 1.2);
    shape(ctx, r, (c) => poly(c, [[-r * 0.4, -r * 0.2], [-r * 0.72, -r * 0.9], [-r * 0.16, -r * 0.48]]), light, ink, 0.9);
    shape(ctx, r, (c) => poly(c, [[r * 0.4, -r * 0.2], [r * 0.72, -r * 0.9], [r * 0.16, -r * 0.48]]), light, ink, 0.9);
    blob(ctx, r, -r * 0.08, -r * 0.1, r * 0.4, r * 0.34, accent, ink, 1);
    shape(ctx, r, (c) => poly(c, [[-r * 0.46, r * 0.1], [-r * 1.0, r * 0.14], [-r * 0.56, r * 0.42]]), main, ink, 0.9);
    for (const side of [-1, 1]) dot(ctx, side * r * 0.18, -r * 0.16, r * 0.065, ink);
    for (let i = -1; i <= 1; i++) shape(ctx, r, (c) => poly(c, [[-r * 0.24 + i * r * 0.24, r * 0.18], [r * 0.04 + i * r * 0.24, r * 0.18], [-r * 0.02 + i * r * 0.24, r * 0.42]]), '#ffd166', ink, 0.6);
    shape(ctx, r, (c) => star(c, r * 0.04, r * 0.62, r * 0.14, r * 0.06, 5), light, ink, 0.5);
  }
}

/* ------------------------------------------------------------------ */
/* JUNGLE                                                              */
/* ------------------------------------------------------------------ */

function drawJungle(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  backdrop(ctx, r, main, ink);
  for (let i = 0; i < 4; i++) {
    const a = -2.2 + i * 0.86;
    shape(ctx, r, (c) => oval(c, Math.cos(a) * r * 0.46, Math.sin(a) * r * 0.42, r * 0.34, r * 0.16, a), mix(main, ink, 0.18), ink, 0.7);
  }
  if (form === 'leafcrown') {
    shape(ctx, r, (c) => oval(c, 0, r * 0.12, r * 0.58, r * 0.22), accent, ink, 1);
    for (let i = -2; i <= 2; i++) {
      const a = -1.57 + i * 0.44;
      shape(ctx, r, (c) => poly(c, [[i * r * 0.2, r * 0.06], [i * r * 0.26 + Math.cos(a) * r * 0.28, r * 0.06 + Math.sin(a) * r * 0.44], [i * r * 0.2 + r * 0.16, r * 0.14]]), i % 2 ? main : light, ink, 0.8);
    }
    face(ctx, r, 0, r * 0.38, r * 0.09, ink, { light: WHITE });
    dot(ctx, 0, r * 0.16, r * 0.1, accent, ink);
  } else if (form === 'monkeytail') {
    line(ctx, r, (c) => { c.moveTo(r * 0.42, r * 0.42); c.bezierCurveTo(r * 1.0, r * 0.2, r * 0.98, -r * 0.72, r * 0.42, -r * 0.38); }, ink, 1.8);
    line(ctx, r, (c) => { c.moveTo(r * 0.42, r * 0.42); c.bezierCurveTo(r * 1.0, r * 0.2, r * 0.98, -r * 0.72, r * 0.42, -r * 0.38); }, main, 1.1);
    blob(ctx, r, -r * 0.06, r * 0.1, r * 0.5, r * 0.48, main, ink, 1.15);
    blob(ctx, r, -r * 0.06, -r * 0.06, r * 0.3, r * 0.28, light, ink, 0.9);
    for (const side of [-1, 1]) shape(ctx, r, (c) => circle(c, -r * 0.06 + side * r * 0.48, r * 0.08, r * 0.18), accent, ink, 0.85);
    face(ctx, r, -r * 0.06, -r * 0.04, r * 0.08, ink, { light: WHITE, blush: accent });
  } else if (form === 'bigleaf') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.78, r * 0.76);
      c.quadraticCurveTo(-r * 0.8, -r * 0.72, r * 0.2, -r * 0.8);
      c.quadraticCurveTo(r * 0.86, -r * 0.44, r * 0.46, r * 0.36);
      c.quadraticCurveTo(r * 0.1, r * 0.84, -r * 0.78, r * 0.76);
      c.closePath();
    }, main, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(-r * 0.74, r * 0.74); c.quadraticCurveTo(r * 0.1, r * 0.1, r * 0.54, -r * 0.54); }, ink, 1.2);
    for (let i = 0; i < 4; i++) {
      line(ctx, r, (c) => { c.moveTo(-r * 0.34 + i * r * 0.2, r * 0.48 - i * r * 0.2); c.lineTo(-r * 0.08 + i * r * 0.2, r * 0.28 - i * r * 0.16); }, light, 0.8);
      line(ctx, r, (c) => { c.moveTo(-r * 0.34 + i * r * 0.2, r * 0.48 - i * r * 0.2); c.lineTo(-r * 0.36 + i * r * 0.2, r * 0.16 - i * r * 0.12); }, light, 0.8);
    }
    face(ctx, r, r * 0.08, r * 0.16, r * 0.08, ink, { light: WHITE });
  } else if (form === 'treefrog') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.9, r * 0.44); c.lineTo(r * 0.9, r * 0.36); }, ink, 1.8);
    shape(ctx, r, (c) => oval(c, 0, r * 0.14, r * 0.52, r * 0.38), main, ink, 1.1);
    blob(ctx, r, -r * 0.4, r * 0.52, r * 0.18, r * 0.12, accent, ink, 0.9);
    blob(ctx, r, r * 0.4, r * 0.5, r * 0.18, r * 0.12, accent, ink, 0.9);
    for (const side of [-1, 1]) {
      shape(ctx, r, (c) => circle(c, side * r * 0.3, -r * 0.24, r * 0.2), main, ink, 1);
      dot(ctx, side * r * 0.3, -r * 0.26, r * 0.1, light);
      dot(ctx, side * r * 0.3, -r * 0.26, r * 0.055, ink);
    }
    line(ctx, r, (c) => { c.moveTo(-r * 0.16, r * 0.14); c.quadraticCurveTo(0, r * 0.4, r * 0.16, r * 0.14); }, ink, 0.9);
    for (const side of [-1, 1]) dot(ctx, side * r * 0.56, r * 0.08, r * 0.07, accent, ink);
  } else if (form === 'vineswing') {
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.94); c.bezierCurveTo(-r * 0.68, -r * 0.5, r * 0.68, r * 0.1, 0, r * 0.5); }, ink, 1.8);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.94); c.bezierCurveTo(-r * 0.68, -r * 0.5, r * 0.68, r * 0.1, 0, r * 0.5); }, main, 1.1);
    shape(ctx, r, (c) => rr(c, -r * 0.36, r * 0.42, r * 0.72, r * 0.16, r * 0.08), accent, ink, 0.9);
    for (let i = 0; i < 4; i++) shape(ctx, r, (c) => oval(c, (-0.3 + i * 0.2) * r, r * 0.68, r * 0.11, r * 0.18, i % 2 ? 0.4 : -0.4), i % 2 ? light : main, ink, 0.65);
    for (const side of [-1, 1]) shape(ctx, r, (c) => circle(c, side * r * 0.42, -r * 0.04, r * 0.1), accent, ink, 0.65);
    face(ctx, r, 0, -r * 0.12, r * 0.085, ink, { light: WHITE, mouth: false });
  } else if (form === 'riverboat') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.78, r * 0.16);
      c.lineTo(r * 0.78, r * 0.16);
      c.quadraticCurveTo(r * 0.52, r * 0.62, 0, r * 0.62);
      c.quadraticCurveTo(-r * 0.52, r * 0.62, -r * 0.78, r * 0.16);
      c.closePath();
    }, main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.14, -r * 0.56, r * 0.28, r * 0.7, r * 0.06), light, ink, 0.9);
    shape(ctx, r, (c) => poly(c, [[r * 0.18, -r * 0.44], [r * 0.64, -r * 0.16], [r * 0.18, r * 0.02]]), accent, ink, 0.85);
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.moveTo(-r * 0.74 + i * r * 0.2, r * 0.78); c.quadraticCurveTo(-r * 0.56 + i * r * 0.2, r * 0.66, -r * 0.38 + i * r * 0.2, r * 0.78); }, accent, 1);
    face(ctx, r, 0, r * 0.3, r * 0.065, ink, { light: WHITE, mouth: false });
  } else if (form === 'tigerstripe') {
    blob(ctx, r, 0, r * 0.04, r * 0.54, r * 0.5, main, ink, 1.15);
    for (const side of [-1, 1]) shape(ctx, r, (c) => poly(c, [[side * r * 0.38, -r * 0.34], [side * r * 0.56, -r * 0.76], [side * r * 0.16, -r * 0.46]]), main, ink, 0.9);
    for (let i = -1; i <= 1; i++) line(ctx, r, (c) => { c.moveTo(i * r * 0.24, -r * 0.44); c.lineTo(i * r * 0.18, -r * 0.24); }, accent, 1.1);
    for (const side of [-1, 1]) {
      line(ctx, r, (c) => { c.moveTo(side * r * 0.46, -r * 0.02); c.lineTo(side * r * 0.36, r * 0.08); }, accent, 1.1);
      line(ctx, r, (c) => { c.moveTo(side * r * 0.46, r * 0.2); c.lineTo(side * r * 0.34, r * 0.28); }, accent, 1.1);
    }
    shape(ctx, r, (c) => oval(c, 0, r * 0.26, r * 0.28, r * 0.2), light, ink, 0.85);
    face(ctx, r, 0, -r * 0.04, r * 0.09, ink, { light: WHITE, mouth: false });
    shape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.2], [r * 0.08, r * 0.2], [0, r * 0.32]]), accent, ink, 0.55);
  } else if (form === 'toucanbeak') {
    blob(ctx, r, -r * 0.12, r * 0.14, r * 0.44, r * 0.48, main, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[-r * 0.1, -r * 0.12], [r * 0.94, -r * 0.04], [r * 0.68, r * 0.26], [r * 0.12, r * 0.18]]), accent, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(r * 0.14, r * 0.04); c.lineTo(r * 0.8, r * 0.02); }, ink, 0.85);
    blob(ctx, r, -r * 0.16, r * 0.06, r * 0.28, r * 0.34, light, ink, 0.8);
    dot(ctx, -r * 0.06, -r * 0.14, r * 0.09, WHITE);
    dot(ctx, -r * 0.06, -r * 0.14, r * 0.045, ink);
    shape(ctx, r, (c) => oval(c, -r * 0.52, r * 0.34, r * 0.2, r * 0.12, -0.4), mix(main, light, 0.25), ink, 0.75);
    shape(ctx, r, (c) => oval(c, -r * 0.52, r * 0.56, r * 0.14, r * 0.1, 0.4), mix(main, ink, 0.15), ink, 0.75);
  } else if (form === 'leafidol') {
    shape(ctx, r, (c) => rr(c, -r * 0.46, -r * 0.66, r * 0.92, r * 1.32, r * 0.26), main, ink, 1.2);
    shape(ctx, r, (c) => rr(c, -r * 0.34, -r * 0.44, r * 0.68, r * 0.26, r * 0.08), light, ink, 0.8);
    for (const side of [-1, 1]) {
      dot(ctx, side * r * 0.2, -r * 0.12, r * 0.1, accent, ink);
      dot(ctx, side * r * 0.2, -r * 0.12, r * 0.09, light);
      dot(ctx, side * r * 0.24, r * 0.24, r * 0.1, accent, ink);
    }
    shape(ctx, r, (c) => rr(c, -r * 0.24, r * 0.46, r * 0.48, r * 0.14, r * 0.05), ink, ink, 0.6);
    for (const side of [-1, 1]) shape(ctx, r, (c) => oval(c, side * r * 0.6, -r * 0.34, r * 0.2, r * 0.1, side * 0.5), accent, ink, 0.7);
    shape(ctx, r, (c) => star(c, 0, -r * 0.7, r * 0.16, r * 0.07, 4), light, ink, 0.55);
  } else {
    blob(ctx, r, 0, r * 0.06, r * 0.54, r * 0.5, accent, ink, 1.2);
    for (const side of [-1, 1]) shape(ctx, r, (c) => poly(c, [[side * r * 0.42, -r * 0.28], [side * r * 0.66, -r * 0.76], [side * r * 0.18, -r * 0.46]]), accent, ink, 0.9);
    for (let i = -1; i <= 1; i++) dot(ctx, i * r * 0.22, -r * 0.52, r * 0.07, ink);
    for (const side of [-1, 1]) {
      dot(ctx, side * r * 0.22, -r * 0.04, r * 0.075, ink);
      dot(ctx, side * r * 0.22 - r * 0.02, -r * 0.06, r * 0.03, light);
    }
    shape(ctx, r, (c) => oval(c, 0, r * 0.28, r * 0.28, r * 0.2), light, ink, 0.85);
    shape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.2], [r * 0.08, r * 0.2], [0, r * 0.34]]), ink, ink, 0.5);
    for (const side of [-1, 1]) for (let i = 0; i < 2; i++) line(ctx, r, (c) => { c.moveTo(side * r * 0.2, r * 0.3 + i * r * 0.06); c.lineTo(side * r * 0.56, r * 0.24 + i * r * 0.12); }, ink, 0.55);
    shape(ctx, r, (c) => star(c, 0, -r * 0.86, r * 0.18, r * 0.08, 4), light, ink, 0.55);
  }
}

/* ------------------------------------------------------------------ */
/* CLOCK TOWER                                                         */
/* ------------------------------------------------------------------ */

function drawClockTower(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  shape(ctx, r, (c) => circle(c, 0, 0, r * 0.9), light, ink, 1.15);
  shape(ctx, r, (c) => circle(c, 0, 0, r * 0.74), mix(main, light, 0.2), ink, 0.8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    dot(ctx, Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, i % 3 === 0 ? r * 0.07 : r * 0.035, ink);
  }
  if (form === 'geartick') {
    gear(ctx, r, 0, 0, r * 0.48, 8, main, ink);
    line(ctx, r, (c) => { c.moveTo(0, 0); c.lineTo(0, -r * 0.3); c.moveTo(0, 0); c.lineTo(r * 0.22, r * 0.1); }, accent, 1.4);
    dot(ctx, 0, 0, r * 0.07, accent, ink);
    for (const side of [-1, 1]) dot(ctx, side * r * 0.84, -r * 0.5, r * 0.075, accent, ink);
  } else if (form === 'bellclapper') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.5, r * 0.28);
      c.quadraticCurveTo(-r * 0.5, -r * 0.62, 0, -r * 0.7);
      c.quadraticCurveTo(r * 0.5, -r * 0.62, r * 0.5, r * 0.28);
      c.closePath();
    }, main, ink, 1.2);
    shape(ctx, r, (c) => rr(c, -r * 0.6, r * 0.24, r * 1.2, r * 0.16, r * 0.08), accent, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(0, r * 0.34); c.lineTo(0, r * 0.6); }, ink, 1.6);
    shape(ctx, r, (c) => circle(c, 0, r * 0.66, r * 0.16), light, ink, 0.9);
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.arc(0, r * 0.5, r * (0.72 + i * 0.12), 0.3, 0.9); }, accent, 0.9);
  } else if (form === 'hourhand') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      line(ctx, r, (c) => { c.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3); c.lineTo(Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.48); }, ink, 0.8);
    }
    shape(ctx, r, (c) => poly(c, [[-r * 0.12, r * 0.1], [0, -r * 0.6], [r * 0.12, r * 0.1]]), accent, ink, 0.95);
    shape(ctx, r, (c) => poly(c, [[-r * 0.1, -r * 0.08], [r * 0.5, r * 0.14], [-r * 0.12, r * 0.16]]), main, ink, 0.95);
    dot(ctx, 0, 0, r * 0.11, light, ink);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.82); c.lineTo(0, -r * 0.66); }, ink, 1.4);
  } else if (form === 'pendulum') {
    shape(ctx, r, (c) => rr(c, -r * 0.74, -r * 0.74, r * 1.48, r * 1.48, r * 0.12), main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.56, -r * 0.56, r * 1.12, r * 1.12, r * 0.08), light, ink, 0.8);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.46); c.lineTo(r * 0.2, r * 0.4); }, ink, 1.6);
    shape(ctx, r, (c) => circle(c, r * 0.2, r * 0.48, r * 0.22), accent, ink, 1);
    for (const x of [-0.42, 0.42]) shape(ctx, r, (c) => rr(c, x * r - r * 0.08, r * 0.5, r * 0.16, r * 0.2, r * 0.04), accent, ink, 0.7);
  } else if (form === 'cuckoobird') {
    shape(ctx, r, (c) => rr(c, -r * 0.56, -r * 0.46, r * 1.12, r * 0.96, r * 0.14), main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.36, -r * 0.62, r * 0.72, r * 0.56, r * 0.12), light, ink, 0.95);
    blob(ctx, r, 0, -r * 0.38, r * 0.24, r * 0.22, main, ink, 0.85);
    shape(ctx, r, (c) => poly(c, [[-r * 0.18, -r * 0.42], [r * 0.18, -r * 0.42], [0, -r * 0.22]]), accent, ink, 0.8);
    for (const side of [-1, 1]) dot(ctx, side * r * 0.1, -r * 0.46, r * 0.05, ink);
    for (let i = 0; i < 3; i++) dot(ctx, -r * 0.26 + i * r * 0.26, r * 0.14, r * 0.055, accent, ink);
  } else if (form === 'roofspire') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.62, r * 0.38], [0, -r * 0.72], [r * 0.62, r * 0.38]]), main, ink, 1.2);
    shape(ctx, r, (c) => rr(c, -r * 0.66, r * 0.34, r * 1.32, r * 0.18, r * 0.06), accent, ink, 0.95);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.72); c.lineTo(0, -r * 1.04); }, ink, 1.5);
    shape(ctx, r, (c) => poly(c, [[0, -r * 1.04], [r * 0.3, -r * 0.88], [0, -r * 0.72]]), accent, ink, 0.8);
    shape(ctx, r, (c) => rr(c, -r * 0.14, r * 0.48, r * 0.28, r * 0.34, r * 0.09), light, ink, 0.85);
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.moveTo(-r * 0.42 + i * r * 0.12, r * 0.16); c.lineTo(-r * 0.32 + i * r * 0.12, r * 0.28); }, ink, 0.6);
  } else if (form === 'cogstack') {
    gear(ctx, r, 0, -r * 0.34, r * 0.32, 7, main, ink);
    gear(ctx, r, -r * 0.38, r * 0.26, r * 0.26, 6, accent, ink);
    gear(ctx, r, r * 0.38, r * 0.26, r * 0.26, 6, light, ink);
    for (const side of [-1, 1]) dot(ctx, side * r * 0.68, -r * 0.34, r * 0.07, accent, ink);
    line(ctx, r, (c) => { c.moveTo(-r * 0.2, -r * 0.34); c.lineTo(r * 0.2, -r * 0.34); }, ink, 0.7);
  } else if (form === 'sandtimer') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.44, -r * 0.62], [r * 0.44, -r * 0.62], [r * 0.1, 0], [r * 0.44, r * 0.62], [-r * 0.44, r * 0.62], [-r * 0.1, 0]]), light, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[-r * 0.28, r * 0.56], [r * 0.28, r * 0.56], [0, r * 0.16]]), accent, ink, 0.75);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.3); c.lineTo(0, r * 0.1); }, accent, 1.2);
    for (const y of [-0.66, 0.66]) shape(ctx, r, (c) => rr(c, -r * 0.54, y * r - r * 0.09, r * 1.08, r * 0.18, r * 0.06), main, ink, 0.85);
    for (const side of [-1, 1]) line(ctx, r, (c) => { c.moveTo(side * r * 0.58, -r * 0.62); c.lineTo(side * r * 0.58, r * 0.62); }, ink, 1.3);
  } else if (form === 'clockkeeper') {
    shape(ctx, r, (c) => rr(c, -r * 0.48, -r * 0.38, r * 0.96, r * 0.94, r * 0.22), main, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[-r * 0.42, -r * 0.34], [0, -r * 0.86], [r * 0.42, -r * 0.34]]), accent, ink, 1);
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.34), light, ink, 0.9);
    line(ctx, r, (c) => { c.moveTo(0, 0); c.lineTo(0, -r * 0.22); c.moveTo(0, 0); c.lineTo(r * 0.16, r * 0.08); }, ink, 1);
    face(ctx, r, 0, r * 0.48, r * 0.07, ink, { mouth: false, light: WHITE });
    for (const side of [-1, 1]) dot(ctx, side * r * 0.62, r * 0.14, r * 0.12, accent, ink);
  } else {
    shape(ctx, r, (c) => circle(c, -r * 0.34, -r * 0.3, r * 0.42), main, ink, 1.15);
    shape(ctx, r, (c) => circle(c, r * 0.38, r * 0.22, r * 0.36), accent, ink, 1.05);
    line(ctx, r, (c) => { c.moveTo(-r * 0.34, -r * 0.3); c.lineTo(-r * 0.1, -r * 0.5); c.moveTo(-r * 0.34, -r * 0.3); c.lineTo(-r * 0.16, -r * 0.02); }, ink, 1.1);
    line(ctx, r, (c) => { c.moveTo(r * 0.38, r * 0.22); c.lineTo(r * 0.58, r * 0.1); c.moveTo(r * 0.38, r * 0.22); c.lineTo(r * 0.22, r * 0.42); }, ink, 1.1);
    shape(ctx, r, (c) => star(c, 0, -r * 0.76, r * 0.2, r * 0.09, 4), light, ink, 0.65);
    for (const [x, y] of [[-0.7, 0.48], [0.72, -0.46], [0.1, 0.76]]) dot(ctx, x * r, y * r, r * 0.075, light, ink);
    face(ctx, r, -r * 0.34, -r * 0.3, r * 0.07, ink, { light: WHITE, mouth: false });
  }
}

/* ------------------------------------------------------------------ */
/* DREAM                                                               */
/* ------------------------------------------------------------------ */

function drawDream(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  const cloud = (x: number, y: number, rad: number, fill: string): void => {
    shape(ctx, r, (c) => circle(c, x - rad * 0.5, y + rad * 0.1, rad * 0.5), fill, ink, 0.8);
    shape(ctx, r, (c) => circle(c, x + rad * 0.5, y + rad * 0.12, rad * 0.44), fill, ink, 0.8);
    shape(ctx, r, (c) => circle(c, x, y - rad * 0.14, rad * 0.62), fill, ink, 0.85);
  };
  cloud(0, r * 0.58, r * 0.72, light);
  if (form === 'pillowpuff') {
    shape(ctx, r, (c) => rr(c, -r * 0.66, -r * 0.42, r * 1.32, r * 0.86, r * 0.26), main, ink, 1.15);
    for (const side of [-1, 1]) shape(ctx, r, (c) => rr(c, side * r * 0.62 - r * 0.12, -r * 0.2, r * 0.24, r * 0.42, r * 0.08), mix(main, ink, 0.15), ink, 0.8);
    face(ctx, r, 0, -r * 0.06, r * 0.1, ink, { light: WHITE, blush: accent });
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.moveTo(-r * 0.16 + i * r * 0.16, r * 0.04); c.lineTo(-r * 0.16 + i * r * 0.16, r * 0.12); }, ink, 0.6);
  } else if (form === 'nightcap') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.5, r * 0.16], [r * 0.58, r * 0.16], [r * 0.34, -r * 0.72], [-r * 0.08, -r * 0.44]]), main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.62, r * 0.08, r * 1.3, r * 0.22, r * 0.1), light, ink, 0.9);
    shape(ctx, r, (c) => circle(c, r * 0.42, -r * 0.76, r * 0.16), accent, ink, 0.85);
    shape(ctx, r, (c) => star(c, -r * 0.16, -r * 0.26, r * 0.16, r * 0.07, 4), accent, ink, 0.55);
    face(ctx, r, -r * 0.06, r * 0.46, r * 0.09, ink, { light: WHITE, mouth: false });
    for (const side of [-1, 1]) line(ctx, r, (c) => { c.moveTo(-r * 0.06 + side * r * 0.34, r * 0.48); c.lineTo(-r * 0.06 + side * r * 0.24, r * 0.44); }, ink, 0.8);
  } else if (form === 'sleepymoon') {
    shape(ctx, r, (c) => {
      c.moveTo(r * 0.44, -r * 0.7);
      c.quadraticCurveTo(-r * 0.72, -r * 0.62, -r * 0.58, r * 0.14);
      c.quadraticCurveTo(-r * 0.44, r * 0.76, r * 0.44, r * 0.6);
      c.quadraticCurveTo(-r * 0.14, r * 0.12, r * 0.44, -r * 0.7);
      c.closePath();
    }, accent, ink, 1.2);
    for (const side of [-1, 1]) line(ctx, r, (c) => { c.moveTo(-r * 0.3, -r * 0.08 + side * r * 0.3); c.quadraticCurveTo(-r * 0.2, -r * 0.02 + side * r * 0.3, -r * 0.1, -r * 0.08 + side * r * 0.3); }, ink, 0.9);
    blob(ctx, r, -r * 0.2, r * 0.12, r * 0.08, r * 0.06, main, ink, 0.5);
    face(ctx, r, -r * 0.26, r * 0.26, r * 0.055, ink, { mouth: false });
    shape(ctx, r, (c) => star(c, r * 0.26, -r * 0.74, r * 0.2, r * 0.09, 4), light, ink, 0.6);
    dot(ctx, r * 0.62, -r * 0.2, r * 0.06, accent, ink);
  } else if (form === 'cloudbed') {
    shape(ctx, r, (c) => rr(c, -r * 0.66, r * 0.14, r * 1.32, r * 0.5, r * 0.16), main, ink, 1.05);
    shape(ctx, r, (c) => rr(c, -r * 0.46, -r * 0.4, r * 0.5, r * 0.34, r * 0.12), light, ink, 0.9);
    shape(ctx, r, (c) => rr(c, -r * 0.4, -r * 0.1, r * 0.94, r * 0.34, r * 0.14), accent, ink, 0.95);
    for (let i = 0; i < 4; i++) dot(ctx, -r * 0.24 + i * r * 0.24, r * 0.26, r * 0.07, i % 2 ? light : accent, ink);
    face(ctx, r, -r * 0.2, -r * 0.26, r * 0.065, ink, { light: WHITE, mouth: false });
  } else if (form === 'stardoor') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.48, r * 0.74);
      c.lineTo(-r * 0.48, -r * 0.16);
      c.quadraticCurveTo(0, -r * 0.9, r * 0.48, -r * 0.16);
      c.lineTo(r * 0.48, r * 0.74);
      c.closePath();
    }, main, ink, 1.15);
    shape(ctx, r, (c) => star(c, 0, r * 0.04, r * 0.3, r * 0.13, 5), accent, ink, 0.8);
    dot(ctx, r * 0.26, r * 0.32, r * 0.055, light, ink);
    shape(ctx, r, (c) => rr(c, -r * 0.62, r * 0.68, r * 1.24, r * 0.2, r * 0.07), light, ink, 0.85);
    for (const [x, y] of [[-0.66, -0.4], [0.68, -0.52], [0.6, 0.1]]) shape(ctx, r, (c) => star(c, x * r, y * r, r * 0.1, r * 0.045, 4), accent, ink, 0.45);
  } else if (form === 'catcherhoop') {
    shape(ctx, r, (c) => circle(c, 0, -r * 0.14, r * 0.48), main, ink, 1.1);
    shape(ctx, r, (c) => circle(c, 0, -r * 0.14, r * 0.34), light, ink, 0.8);
    for (let i = 0; i < 5; i++) {
      const x = (-0.32 + i * 0.16) * r;
      line(ctx, r, (c) => { c.moveTo(x * 0.8, r * 0.16); c.lineTo(x, r * 0.86); }, ink, 0.8);
      shape(ctx, r, (c) => oval(c, x, r * (0.8 + (i % 2) * 0.08), r * 0.07, r * 0.15, i % 2 ? 0.3 : -0.3), i % 2 ? accent : main, ink, 0.6);
    }
    for (let i = 0; i < 3; i++) dot(ctx, (-0.18 + i * 0.18) * r, -r * 0.14, r * 0.065, accent, ink);
  } else if (form === 'countingsheep') {
    puffs(ctx, r, 0, -r * 0.14, r * 0.5, light, ink, 5);
    blob(ctx, r, 0, -r * 0.12, r * 0.4, r * 0.36, light, ink, 1.05);
    blob(ctx, r, -r * 0.38, -r * 0.36, r * 0.2, r * 0.2, main, ink, 0.9);
    face(ctx, r, -r * 0.38, -r * 0.36, r * 0.055, ink, { light: WHITE, mouth: false });
    for (const x of [-0.22, 0.22]) shape(ctx, r, (c) => rr(c, x * r - r * 0.06, r * 0.26, r * 0.12, r * 0.3, r * 0.05), ink, ink, 0.6);
    shape(ctx, r, (c) => star(c, r * 0.56, -r * 0.56, r * 0.16, r * 0.07, 4), accent, ink, 0.5);
    for (let i = 0; i < 3; i++) dot(ctx, r * (0.66 + i * 0.12), -r * (0.2 + i * 0.18), r * 0.045, i % 2 ? main : accent, ink);
  } else if (form === 'twinkletrail') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.82, r * 0.46);
      c.quadraticCurveTo(-r * 0.2, r * 0.56, r * 0.12, r * 0.04);
      c.quadraticCurveTo(r * 0.34, -r * 0.28, r * 0.7, -r * 0.34);
      c.quadraticCurveTo(r * 0.4, -r * 0.04, r * 0.28, r * 0.24);
      c.quadraticCurveTo(-r * 0.1, r * 0.86, -r * 0.82, r * 0.46);
      c.closePath();
    }, main, ink, 1.05);
    shape(ctx, r, (c) => star(c, r * 0.46, -r * 0.46, r * 0.36, r * 0.15, 5), accent, ink, 0.95);
    for (const [x, y, s] of [[-0.66, 0.22, 0.1], [-0.38, 0.42, 0.07], [0.06, 0.36, 0.09], [-0.56, -0.16, 0.08]]) {
      shape(ctx, r, (c) => star(c, x * r, y * r, s * r, s * r * 0.42, 4), light, ink, 0.45);
    }
    face(ctx, r, 0.46, -r * 0.46, r * 0.055, ink, { light: WHITE, mouth: false });
  } else if (form === 'lullabybird') {
    blob(ctx, r, -r * 0.1, r * 0.06, r * 0.48, r * 0.46, main, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[-r * 0.42, -r * 0.1], [-r * 0.84, -r * 0.36], [-r * 0.46, r * 0.14]]), accent, ink, 0.9);
    shape(ctx, r, (c) => oval(c, -r * 0.34, r * 0.16, r * 0.2, r * 0.3, 0.5), light, ink, 0.85);
    shape(ctx, r, (c) => poly(c, [[-r * 0.5, r * 0.04], [-r * 0.82, r * 0.12], [-r * 0.5, r * 0.2]]), '#ffd166', ink, 0.75);
    dot(ctx, -r * 0.36, -r * 0.06, r * 0.07, WHITE);
    dot(ctx, -r * 0.36, -r * 0.06, r * 0.035, ink);
    shape(ctx, r, (c) => rr(c, -r * 0.56, -r * 0.42, r * 0.36, r * 0.14, r * 0.05), accent, ink, 0.65);
    line(ctx, r, (c) => { c.moveTo(-r * 0.22, -r * 0.52); c.lineTo(-r * 0.22, r * 0.32); }, ink, 0.8);
    for (let i = 0; i < 3; i++) {
      const x = (0.36 + i * 0.2) * r;
      const y = (-0.5 + (i % 2) * 0.34) * r;
      shape(ctx, r, (c) => circle(c, x, y, r * 0.09), light, ink, 0.65);
      line(ctx, r, (c) => { c.moveTo(x + r * 0.09, y - r * 0.06); c.lineTo(x + r * 0.09, y - r * 0.42); }, ink, 0.85);
    }
  } else {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.86, r * 0.34);
      c.quadraticCurveTo(-r * 0.7, -r * 0.42, 0, -r * 0.34);
      c.quadraticCurveTo(r * 0.72, -r * 0.26, r * 0.88, r * 0.34);
      c.quadraticCurveTo(r * 0.3, r * 0.64, 0, r * 0.5);
      c.quadraticCurveTo(-r * 0.3, r * 0.64, -r * 0.86, r * 0.34);
      c.closePath();
    }, accent, ink, 1.15);
    shape(ctx, r, (c) => circle(c, -r * 0.08, -r * 0.36, r * 0.26), main, ink, 1);
    shape(ctx, r, (c) => poly(c, [[-r * 0.2, -r * 0.56], [r * 0.04, -r * 0.84], [r * 0.08, -r * 0.54]]), main, ink, 0.85);
    face(ctx, r, -r * 0.08, -r * 0.38, r * 0.065, ink, { light: WHITE, mouth: false });
    for (let i = 0; i < 3; i++) dot(ctx, (0.36 + i * 0.16) * r, (0.16 + (i % 2) * 0.14) * r, r * 0.06, light, ink);
    shape(ctx, r, (c) => star(c, r * 0.56, -r * 0.62, r * 0.18, r * 0.08, 4), light, ink, 0.55);
  }
}

/* ------------------------------------------------------------------ */
/* PUZZLE                                                              */
/* ------------------------------------------------------------------ */

function drawPuzzle(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  backdrop(ctx, r, main, ink);
  if (form === 'oddpiece') {
    shape(ctx, r, (c) => rr(c, -r * 0.52, -r * 0.52, r * 1.04, r * 1.04, r * 0.16), main, ink, 1.2);
    for (const [x, y] of [[0, -0.52], [0.52, 0], [0, 0.52], [-0.52, 0]]) shape(ctx, r, (c) => circle(c, x * r, y * r, r * 0.2), main, ink, 1);
    shape(ctx, r, (c) => circle(c, r * 0.52, 0, r * 0.36), accent, ink, 1.05);
    shape(ctx, r, (c) => circle(c, r * 0.52, 0, r * 0.18), light, ink, 0.6);
    face(ctx, r, -r * 0.08, -r * 0.04, r * 0.09, ink, { light: WHITE });
  } else if (form === 'squarepair') {
    shape(ctx, r, (c) => rr(c, -r * 0.78, -r * 0.42, r * 0.74, r * 0.84, r * 0.14), main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, r * 0.04, -r * 0.42, r * 0.74, r * 0.84, r * 0.14), accent, ink, 1.15);
    for (const [x, y] of [[-0.42, 0], [0.42, 0]]) shape(ctx, r, (c) => circle(c, x * r, y * r, r * 0.16), light, ink, 0.85);
    for (const side of [-1, 1]) face(ctx, r, side * r * 0.4, -r * 0.04, r * 0.075, ink, { light: WHITE, mouth: false });
    line(ctx, r, (c) => { c.moveTo(-r * 0.52, r * 0.28); c.quadraticCurveTo(-r * 0.42, r * 0.44, -r * 0.32, r * 0.28); c.moveTo(r * 0.32, r * 0.28); c.quadraticCurveTo(r * 0.42, r * 0.44, r * 0.52, r * 0.28); }, ink, 0.8);
  } else if (form === 'dotgrid') {
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        shape(ctx, r, (c) => rr(c, x * r * 0.46 - r * 0.18, y * r * 0.46 - r * 0.18, r * 0.36, r * 0.36, r * 0.09), (x + y + 2) % 2 ? main : light, ink, 0.85);
        dot(ctx, x * r * 0.46, y * r * 0.46, r * 0.1, (x + y + 4) % 3 === 0 ? accent : main, ink);
      }
    }
    dot(ctx, 0, 0, r * 0.16, accent, ink);
    line(ctx, r, (c) => { c.moveTo(-r * 0.64, -r * 0.74); c.lineTo(r * 0.64, r * 0.74); }, accent, 1.1);
  } else if (form === 'mazeball') {
    shape(ctx, r, (c) => rr(c, -r * 0.66, -r * 0.66, r * 1.32, r * 1.32, r * 0.14), light, ink, 1.1);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.46, -r * 0.44); c.lineTo(r * 0.16, -r * 0.44); c.lineTo(r * 0.16, -r * 0.04);
      c.lineTo(-r * 0.16, -r * 0.04); c.lineTo(-r * 0.16, r * 0.36); c.lineTo(r * 0.46, r * 0.36);
    }, ink, 1.4);
    shape(ctx, r, (c) => circle(c, r * 0.32, r * 0.44, r * 0.18), accent, ink, 1);
    face(ctx, r, r * 0.32, r * 0.44, r * 0.055, ink, { light: WHITE, mouth: false });
    for (const side of [-1, 1]) shape(ctx, r, (c) => rr(c, side * r * 0.7 - r * 0.08, -r * 0.18, r * 0.16, r * 0.36, r * 0.04), main, ink, 0.7);
  } else if (form === 'matchpair') {
    for (const side of [-1, 1]) {
      shape(ctx, r, (c) => rr(c, side * r * 0.34 - r * 0.28, -r * 0.52, r * 0.56, r * 1.04, r * 0.12), light, ink, 1.1);
      shape(ctx, r, (c) => oval(c, side * r * 0.34, -r * 0.06, r * 0.14, r * 0.18, 0), side > 0 ? accent : main, ink, 0.85);
      shape(ctx, r, (c) => star(c, side * r * 0.34, r * 0.24, r * 0.14, r * 0.06, 4), accent, ink, 0.55);
    }
    line(ctx, r, (c) => { c.moveTo(-r * 0.08, -r * 0.16); c.lineTo(r * 0.08, r * 0.16); }, ink, 1.1);
    dot(ctx, 0, r * 0.56, r * 0.08, accent, ink);
  } else if (form === 'cubefold') {
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.72], [r * 0.62, -r * 0.36], [r * 0.62, r * 0.36], [0, r * 0.72], [-r * 0.62, r * 0.36], [-r * 0.62, -r * 0.36]]), main, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.72], [r * 0.62, -r * 0.36], [0, 0], [-r * 0.62, -r * 0.36]]), light, ink, 0.9);
    shape(ctx, r, (c) => poly(c, [[0, 0], [r * 0.62, -r * 0.36], [r * 0.62, r * 0.36], [0, r * 0.72]]), accent, ink, 0.9);
    shape(ctx, r, (c) => poly(c, [[0, 0], [-r * 0.62, -r * 0.36], [-r * 0.62, r * 0.36], [0, r * 0.72]]), mix(main, ink, 0.12), ink, 0.9);
    for (let i = 0; i < 3; i++) dot(ctx, -r * 0.3 + i * r * 0.2, r * 0.28, r * 0.05, light, ink);
    face(ctx, r, r * 0.28, -r * 0.04, r * 0.06, ink, { light: WHITE, mouth: false });
  } else if (form === 'hiddenpiece') {
    shape(ctx, r, (c) => rr(c, -r * 0.66, -r * 0.6, r * 1.32, r * 1.2, r * 0.16), light, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[-r * 0.5, -r * 0.46], [r * 0.5, -r * 0.46], [r * 0.28, r * 0.1], [-r * 0.28, r * 0.1]]), accent, ink, 1);
    shape(ctx, r, (c) => rr(c, -r * 0.14, -r * 0.98, r * 0.28, r * 1.9, r * 0.14), main, ink, 0.9);
    face(ctx, r, 0, r * 0.06, r * 0.085, ink, { light: WHITE, mouth: false });
    shape(ctx, r, (c) => rr(c, -r * 0.24, r * 0.34, r * 0.48, r * 0.16, r * 0.06), main, ink, 0.8);
  } else if (form === 'tangramcat') {
    for (const side of [-1, 1]) {
      shape(ctx, r, (c) => poly(c, [[side * r * 0.18, -r * 0.18], [side * r * 0.44, -r * 0.7], [side * r * 0.62, -r * 0.14]]), accent, ink, 1);
      dot(ctx, side * r * 0.24, -r * 0.06, r * 0.065, ink);
    }
    shape(ctx, r, (c) => poly(c, [[-r * 0.54, r * 0.02], [0, -r * 0.34], [r * 0.54, r * 0.02], [r * 0.34, r * 0.5], [-r * 0.34, r * 0.5]]), main, ink, 1.1);
    shape(ctx, r, (c) => poly(c, [[-r * 0.1, r * 0.02], [r * 0.1, r * 0.02], [0, r * 0.2]]), light, ink, 0.75);
    shape(ctx, r, (c) => poly(c, [[-r * 0.3, r * 0.3], [-r * 0.14, r * 0.14], [r * 0.14, r * 0.14], [r * 0.3, r * 0.3]]), accent, ink, 0.75);
    for (const side of [-1, 1]) line(ctx, r, (c) => { c.moveTo(side * r * 0.14, r * 0.1); c.lineTo(side * r * 0.5, r * 0.06); }, ink, 0.75);
  } else if (form === 'gridmaster') {
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        shape(ctx, r, (c) => rr(c, (x - 1) * r * 0.42 - r * 0.17, (y - 1) * r * 0.42 - r * 0.17, r * 0.34, r * 0.34, r * 0.07), x === 1 && y === 1 ? accent : (x + y) % 2 ? main : light, ink, 0.8);
      }
    }
    shape(ctx, r, (c) => star(c, 0, 0, r * 0.22, r * 0.1, 5), light, ink, 0.7);
    for (const side of [-1, 1]) dot(ctx, side * r * 0.74, -r * 0.7, r * 0.06, accent, ink);
    shape(ctx, r, (c) => star(c, r * 0.72, r * 0.68, r * 0.14, r * 0.06, 4), light, ink, 0.5);
  } else {
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.7), main, ink, 1.2);
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.5), accent, ink, 0.9);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      line(ctx, r, (c) => { c.moveTo(Math.cos(a) * r * 0.54, Math.sin(a) * r * 0.54); c.lineTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82); }, ink, 1.1);
      dot(ctx, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, r * 0.075, light, ink);
    }
    shape(ctx, r, (c) => star(c, 0, 0, r * 0.3, r * 0.14, 6), light, ink, 0.8);
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.1), ink, ink, 0.5);
  }
}

/* ------------------------------------------------------------------ */
/* NIGHT MARKET                                                        */
/* ------------------------------------------------------------------ */

function drawNightMarket(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  backdrop(ctx, r, mix(main, ink, 0.35), ink);
  if (form === 'lanternrow') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.84, -r * 0.42); c.quadraticCurveTo(0, -r * 0.12, r * 0.84, -r * 0.42); }, ink, 1.4);
    for (let i = -1; i <= 1; i++) {
      const x = i * r * 0.54;
      const y = (i === 0 ? -r * 0.18 : -r * 0.3);
      shape(ctx, r, (c) => oval(c, x, y + r * 0.14, r * 0.2, r * 0.26), accent, ink, 0.95);
      shape(ctx, r, (c) => rr(c, x - r * 0.12, y - r * 0.12, r * 0.24, r * 0.1, r * 0.04), main, ink, 0.7);
      line(ctx, r, (c) => { c.moveTo(x, y + r * 0.4); c.lineTo(x, y + r * 0.56); }, accent, 1.1);
      face(ctx, r, x, y + r * 0.12, r * 0.05, ink, { light: WHITE, mouth: false });
    }
  } else if (form === 'skewerstick') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.72, r * 0.74); c.lineTo(r * 0.66, -r * 0.7); }, ink, 1.7);
    for (let i = 0; i < 4; i++) {
      const x = (-0.36 + i * 0.24) * r;
      const y = (0.36 - i * 0.24) * r;
      shape(ctx, r, (c) => circle(c, x, y, r * 0.19), i === 3 ? accent : main, ink, 0.95);
      shape(ctx, r, (c) => oval(c, x - r * 0.05, y - r * 0.05, r * 0.07, r * 0.05, -0.4), light, ink, 0.35);
    }
    shape(ctx, r, (c) => circle(c, r * 0.68, -r * 0.72, r * 0.13), accent, ink, 0.85);
    face(ctx, r, -r * 0.4, r * 0.36, r * 0.055, ink, { light: WHITE, mouth: false });
  } else if (form === 'steamedbun') {
    shape(ctx, r, (c) => rr(c, -r * 0.72, r * 0.06, r * 1.44, r * 0.58, r * 0.14), main, ink, 1.1);
    for (let i = 0; i < 4; i++) line(ctx, r, (c) => { c.moveTo(-r * 0.54 + i * r * 0.36, r * 0.1); c.lineTo(-r * 0.54 + i * r * 0.36, r * 0.62); }, ink, 0.55);
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.58, r * 0.14);
      c.quadraticCurveTo(-r * 0.56, -r * 0.44, 0, -r * 0.56);
      c.quadraticCurveTo(r * 0.56, -r * 0.44, r * 0.58, r * 0.14);
      c.closePath();
    }, light, ink, 1.15);
    for (let i = -1; i <= 1; i++) line(ctx, r, (c) => { c.moveTo(i * r * 0.14, -r * 0.48); c.lineTo(i * r * 0.22, -r * 0.2); }, ink, 0.7);
    face(ctx, r, 0, -r * 0.08, r * 0.085, ink, { light: WHITE, blush: accent });
    for (let i = 0; i < 3; i++) line(ctx, r, (c) => { c.moveTo(-r * 0.24 + i * r * 0.24, -r * 0.56); c.quadraticCurveTo(-r * 0.34 + i * r * 0.24, -r * 0.8, -r * 0.16 + i * r * 0.24, -r * 0.96); }, WHITE, 1.1);
  } else if (form === 'bubbletea') {
    shape(ctx, r, (c) => poly(c, [[-r * 0.42, -r * 0.32], [r * 0.42, -r * 0.32], [r * 0.3, r * 0.7], [-r * 0.3, r * 0.7]]), main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.5, -r * 0.46, r * 1.0, r * 0.16, r * 0.06), light, ink, 0.85);
    line(ctx, r, (c) => { c.moveTo(r * 0.12, -r * 0.46); c.lineTo(r * 0.36, -r * 0.96); }, accent, 1.6);
    shape(ctx, r, (c) => rr(c, -r * 0.2, -r * 0.1, r * 0.4, r * 0.42, r * 0.1), light, ink, 0.7);
    face(ctx, r, 0, r * 0.06, r * 0.065, ink, { light: WHITE, mouth: false });
    for (let i = 0; i < 5; i++) dot(ctx, (-0.26 + (i % 3) * 0.26) * r, r * (0.42 + Math.floor(i / 3) * 0.14), r * 0.065, ink);
  } else if (form === 'fishball') {
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.74, r * 0.22);
      c.quadraticCurveTo(-r * 0.66, r * 0.72, 0, r * 0.72);
      c.quadraticCurveTo(r * 0.66, r * 0.72, r * 0.74, r * 0.22);
      c.closePath();
    }, main, ink, 1.15);
    shape(ctx, r, (c) => rr(c, -r * 0.84, r * 0.14, r * 1.68, r * 0.14, r * 0.06), light, ink, 0.85);
    for (const [x, y] of [[-0.34, 0.08], [0.1, 0.02], [0.44, 0.14], [-0.06, 0.32], [0.34, 0.4]]) {
      shape(ctx, r, (c) => circle(c, x * r, y * r, r * 0.2), accent, ink, 0.85);
      dot(ctx, (x - 0.06) * r, (y - 0.06) * r, r * 0.05, light);
    }
    face(ctx, r, -r * 0.08, r * 0.46, r * 0.06, ink, { light: WHITE, mouth: false });
    for (const side of [-1, 1]) dot(ctx, side * r * 0.26, r * 0.52, r * 0.06, ink);
  } else if (form === 'foldingfan') {
    shape(ctx, r, (c) => {
      c.moveTo(0, r * 0.68);
      c.arc(0, r * 0.68, r * 1.18, -Math.PI * 0.82, -Math.PI * 0.18);
      c.closePath();
    }, main, ink, 1.15);
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * 0.78 + i * Math.PI * 0.12;
      line(ctx, r, (c) => { c.moveTo(0, r * 0.68); c.lineTo(Math.cos(a) * r * 1.1, r * 0.68 + Math.sin(a) * r * 1.1); }, ink, 0.85);
    }
    shape(ctx, r, (c) => circle(c, 0, r * 0.66, r * 0.13), accent, ink, 0.85);
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI * 0.7 + i * Math.PI * 0.2;
      shape(ctx, r, (c) => circle(c, Math.cos(a) * r * 0.8, r * 0.68 + Math.sin(a) * r * 0.8, r * 0.1), accent, ink, 0.65);
    }
    face(ctx, r, 0, -r * 0.1, r * 0.08, ink, { light: WHITE, mouth: false });
  } else if (form === 'dragonkite') {
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.82], [r * 0.52, -r * 0.12], [0, r * 0.5], [-r * 0.52, -r * 0.12]]), main, ink, 1.15);
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.82); c.lineTo(0, r * 0.5); c.moveTo(-r * 0.52, -r * 0.12); c.lineTo(r * 0.52, -r * 0.12); }, ink, 0.85);
    for (const side of [-1, 1]) {
      shape(ctx, r, (c) => circle(c, side * r * 0.2, -r * 0.14, r * 0.1), accent, ink, 0.75);
      dot(ctx, side * r * 0.2, -r * 0.14, r * 0.04, ink);
      shape(ctx, r, (c) => poly(c, [[side * r * 0.14, -r * 0.74], [side * r * 0.34, -r * 0.98], [side * r * 0.3, -r * 0.64]]), accent, ink, 0.65);
    }
    for (let i = 0; i < 3; i++) shape(ctx, r, (c) => poly(c, [[-r * 0.14, r * (0.34 + i * 0.2)], [r * 0.14, r * (0.34 + i * 0.2)], [i % 2 ? r * 0.26 : -r * 0.26, r * (0.46 + i * 0.2)]]), accent, ink, 0.7);
    line(ctx, r, (c) => { c.moveTo(0, r * 0.5); c.quadraticCurveTo(r * 0.2, r * 0.84, -r * 0.06, r * 0.96); }, ink, 1.1);
  } else if (form === 'sugardragon') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.56, r * 0.82); c.lineTo(r * 0.46, -r * 0.66); }, ink, 1.5);
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.36, r * 0.06);
      c.quadraticCurveTo(-r * 0.66, -r * 0.36, -r * 0.14, -r * 0.62);
      c.quadraticCurveTo(r * 0.3, -r * 0.86, r * 0.54, -r * 0.44);
      c.quadraticCurveTo(r * 0.64, -r * 0.14, r * 0.26, -r * 0.04);
      c.quadraticCurveTo(-r * 0.08, r * 0.04, -r * 0.36, r * 0.06);
      c.closePath();
    }, accent, ink, 1.05);
    for (let i = 0; i < 4; i++) line(ctx, r, (c) => { c.moveTo((-0.28 + i * 0.2) * r, (-0.24 - i * 0.08) * r); c.lineTo((-0.16 + i * 0.2) * r, (-0.42 - i * 0.08) * r); }, ink, 0.65);
    dot(ctx, r * 0.32, -r * 0.42, r * 0.07, ink);
    line(ctx, r, (c) => { c.moveTo(r * 0.5, -r * 0.4); c.quadraticCurveTo(r * 0.76, -r * 0.58, r * 0.66, -r * 0.8); }, ink, 0.9);
    shape(ctx, r, (c) => poly(c, [[-r * 0.44, r * 0.82], [-r * 0.7, r * 0.96], [-r * 0.3, r * 0.94]]), main, ink, 0.75);
  } else if (form === 'stallkeeper') {
    shape(ctx, r, (c) => rr(c, -r * 0.72, -r * 0.36, r * 1.44, r * 0.24, r * 0.08), accent, ink, 0.95);
    for (let i = -2; i <= 2; i++) shape(ctx, r, (c) => poly(c, [[i * r * 0.28 - r * 0.14, -r * 0.36], [i * r * 0.28 + r * 0.14, -r * 0.36], [i * r * 0.28, -r * 0.66]]), i % 2 ? light : main, ink, 0.75);
    line(ctx, r, (c) => { c.moveTo(-r * 0.64, -r * 0.34); c.lineTo(-r * 0.64, r * 0.72); c.moveTo(r * 0.64, -r * 0.34); c.lineTo(r * 0.64, r * 0.72); }, ink, 1.4);
    shape(ctx, r, (c) => rr(c, -r * 0.5, r * 0.24, r * 1.0, r * 0.42, r * 0.1), main, ink, 1);
    blob(ctx, r, 0, -r * 0.06, r * 0.26, r * 0.24, light, ink, 0.95);
    shape(ctx, r, (c) => rr(c, -r * 0.3, -r * 0.3, r * 0.6, r * 0.12, r * 0.05), accent, ink, 0.7);
    face(ctx, r, 0, -r * 0.06, r * 0.065, ink, { light: WHITE });
    for (let i = 0; i < 3; i++) shape(ctx, r, (c) => circle(c, (-0.28 + i * 0.28) * r, r * 0.42, r * 0.1), i === 1 ? accent : main, ink, 0.65);
  } else {
    shape(ctx, r, (c) => circle(c, 0, -r * 0.04, r * 0.64), main, ink, 1.2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      shape(ctx, r, (c) => circle(c, Math.cos(a) * r * 0.66, -r * 0.04 + Math.sin(a) * r * 0.66, r * 0.24), i % 2 ? accent : mix(accent, light, 0.3), ink, 0.85);
    }
    shape(ctx, r, (c) => circle(c, 0, -r * 0.04, r * 0.38), light, ink, 1);
    for (const side of [-1, 1]) {
      dot(ctx, side * r * 0.16, -r * 0.12, r * 0.08, ink);
      shape(ctx, r, (c) => poly(c, [[side * r * 0.08, r * 0.08], [side * r * 0.4, r * 0.26], [side * r * 0.12, r * 0.3]]), accent, ink, 0.65);
    }
    shape(ctx, r, (c) => rr(c, -r * 0.18, r * 0.02, r * 0.36, r * 0.14, r * 0.06), ink, ink, 0.6);
  }
}

/* ------------------------------------------------------------------ */
/* FIREWORKS                                                           */
/* ------------------------------------------------------------------ */

function drawFireworks(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number): void {
  const [light, main, accent] = p;
  backdrop(ctx, r, mix(main, ink, 0.28), ink);
  if (form === 'sparkler') {
    line(ctx, r, (c) => { c.moveTo(-r * 0.34, r * 0.9); c.lineTo(r * 0.08, -r * 0.04); }, ink, 1.7);
    for (let i = 0; i < 9; i++) {
      const a = -2.4 + i * 0.4;
      line(ctx, r, (c) => { c.moveTo(r * 0.1, -r * 0.1); c.lineTo(r * 0.1 + Math.cos(a) * r * 0.58, -r * 0.1 + Math.sin(a) * r * 0.58); }, i % 2 ? accent : light, 1.5);
      dot(ctx, r * 0.1 + Math.cos(a) * r * 0.62, -r * 0.1 + Math.sin(a) * r * 0.62, r * 0.055, i % 2 ? light : accent, ink);
    }
    shape(ctx, r, (c) => star(c, r * 0.1, -r * 0.1, r * 0.26, r * 0.12, 5), accent, ink, 0.75);
    dot(ctx, r * 0.1, -r * 0.1, r * 0.09, light);
  } else if (form === 'rocketpop') {
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.9], [r * 0.3, -r * 0.32], [r * 0.28, r * 0.50], [-r * 0.28, r * 0.50], [-r * 0.3, -r * 0.32]]), main, ink, 1.15);
    shape(ctx, r, (c) => poly(c, [[0, -r * 0.9], [r * 0.3, -r * 0.32], [-r * 0.3, -r * 0.32]]), accent, ink, 0.9);
    for (const side of [-1, 1]) shape(ctx, r, (c) => poly(c, [[side * r * 0.28, r * 0.24], [side * r * 0.56, r * 0.58], [side * r * 0.26, r * 0.56]]), light, ink, 0.85);
    line(ctx, r, (c) => { c.moveTo(0, r * 0.5); c.lineTo(0, r * 0.9); }, ink, 1.5);
    shape(ctx, r, (c) => circle(c, 0, r * 0.94, r * 0.13), accent, ink, 0.75);
    face(ctx, r, 0, -r * 0.06, r * 0.07, ink, { light: WHITE, mouth: false });
  } else if (form === 'fusecoils') {
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.6, r * 0.66);
      c.bezierCurveTo(-r * 0.94, r * 0.2, -r * 0.3, r * 0.08, -r * 0.52, -r * 0.28);
      c.bezierCurveTo(-r * 0.7, -r * 0.56, -r * 0.1, -r * 0.46, r * 0.06, -r * 0.6);
      c.bezierCurveTo(r * 0.26, -r * 0.76, r * 0.52, -r * 0.44, r * 0.40, -r * 0.2);
    }, ink, 1.7);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.6, r * 0.66);
      c.bezierCurveTo(-r * 0.94, r * 0.2, -r * 0.3, r * 0.08, -r * 0.52, -r * 0.28);
      c.bezierCurveTo(-r * 0.7, -r * 0.56, -r * 0.1, -r * 0.46, r * 0.06, -r * 0.6);
    }, main, 1.05);
    shape(ctx, r, (c) => star(c, r * 0.44, -r * 0.2, r * 0.32, r * 0.13, 6), accent, ink, 0.9);
    dot(ctx, r * 0.44, -r * 0.2, r * 0.12, light);
    for (const [x, y] of [[-0.76, 0.36], [-0.42, 0.0], [-0.12, -0.14]]) dot(ctx, x * r, y * r, r * 0.065, accent, ink);
  } else if (form === 'papertube') {
    for (let i = 0; i < 4; i++) {
      shape(ctx, r, (c) => rr(c, (-0.62 + i * 0.32) * r, -r * 0.62 + (i % 2) * r * 0.14, r * 0.26, r * 1.24, r * 0.07), i % 2 ? main : accent, ink, 1);
      shape(ctx, r, (c) => circle(c, (-0.49 + i * 0.32) * r, -r * 0.6 + (i % 2) * r * 0.14, r * 0.13), light, ink, 0.8);
      line(ctx, r, (c) => { c.moveTo((-0.49 + i * 0.32) * r, -r * 0.5 + (i % 2) * r * 0.14); c.lineTo((-0.45 + i * 0.32) * r, -r * 0.94 + (i % 2) * r * 0.14); }, ink, 0.75);
    }
    shape(ctx, r, (c) => rr(c, -r * 0.7, r * 0.26, r * 1.4, r * 0.18, r * 0.06), light, ink, 0.85);
    face(ctx, r, 0, r * 0.56, r * 0.065, ink, { light: WHITE, mouth: false });
  } else if (form === 'peonyburst') {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      line(ctx, r, (c) => { c.moveTo(Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16); c.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78); }, i % 2 ? main : accent, 1.3);
      dot(ctx, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, r * 0.085, i % 2 ? light : accent, ink);
    }
    shape(ctx, r, (c) => star(c, 0, 0, r * 0.3, r * 0.14, 8), light, ink, 0.8);
    dot(ctx, 0, 0, r * 0.12, accent, ink);
    for (let i = 0; i < 4; i++) dot(ctx, Math.cos(i * 1.57 + 0.8) * r * 0.46, Math.sin(i * 1.57 + 0.8) * r * 0.46, r * 0.06, main, ink);
  } else if (form === 'ringburst') {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      dot(ctx, Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, r * 0.085, i % 3 === 0 ? accent : main, ink);
    }
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.56), light, ink, 1.1);
    shape(ctx, r, (c) => circle(c, 0, 0, r * 0.36), accent, ink, 0.9);
    line(ctx, r, (c) => { c.arc(0, 0, r * 0.22, 0.2, 2.2); }, ink, 1.1);
    face(ctx, r, 0, r * 0.02, r * 0.07, ink, { light: WHITE, mouth: false });
  } else if (form === 'willowfall') {
    for (let i = 0; i < 6; i++) {
      const x = (-0.72 + i * 0.29) * r;
      line(ctx, r, (c) => { c.moveTo(0, -r * 0.74); c.quadraticCurveTo(x * 0.6, -r * 0.3, x, r * 0.66); }, i % 2 ? main : accent, 1.2);
      dot(ctx, x, r * 0.7, r * 0.075, i % 2 ? light : accent, ink);
    }
    shape(ctx, r, (c) => star(c, 0, -r * 0.74, r * 0.26, r * 0.12, 7), light, ink, 0.85);
    face(ctx, r, 0, -r * 0.66, r * 0.06, ink, { light: WHITE, mouth: false });
    line(ctx, r, (c) => { c.moveTo(0, -r * 0.96); c.lineTo(0, -r * 0.86); }, ink, 1);
  } else if (form === 'doublebloom') {
    for (const [cx, cy, col] of [[-r * 0.36, -r * 0.12, main], [r * 0.4, r * 0.18, accent]] as const) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + (cx < 0 ? 0.3 : -0.2);
        line(ctx, r, (c) => { c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * r * 0.38, cy + Math.sin(a) * r * 0.38); }, col, 1.2);
        dot(ctx, cx + Math.cos(a) * r * 0.42, cy + Math.sin(a) * r * 0.42, r * 0.065, light, ink);
      }
      shape(ctx, r, (c) => circle(c, cx, cy, r * 0.16), light, ink, 0.8);
    }
    line(ctx, r, (c) => { c.moveTo(-r * 0.76, r * 0.72); c.lineTo(-r * 0.44, r * 0.34); }, ink, 1);
    face(ctx, r, -r * 0.36, -r * 0.12, r * 0.055, ink, { light: WHITE, mouth: false });
  } else if (form === 'finalesky') {
    for (let i = 0; i < 3; i++) {
      const cx = (-0.56 + i * 0.56) * r;
      const cy = (-r * 0.56 + (i % 2) * r * 0.36);
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * TAU + i * 0.5;
        dot(ctx, cx + Math.cos(a) * r * 0.24, cy + Math.sin(a) * r * 0.24, r * 0.075, i % 2 ? accent : light, ink);
        line(ctx, r, (c) => { c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.2); }, main, 0.9);
      }
      dot(ctx, cx, cy, r * 0.08, main, ink);
    }
    shape(ctx, r, (c) => rr(c, -r * 0.82, r * 0.52, r * 1.64, r * 0.32, r * 0.06), ink, ink, 0.7);
    for (let i = 0; i < 4; i++) shape(ctx, r, (c) => rr(c, (-0.66 + i * 0.4) * r, r * (0.34 + (i % 2) * 0.12), r * 0.26, r * 0.2, r * 0.04), i % 2 ? accent : light, ink, 0.6);
    dot(ctx, 0, r * 0.72, r * 0.09, main, ink);
  } else {
    // eclipsecomet (secret): golden eclipse ring, dark moon and comet tail.
    shape(ctx, r, (c) => {
      c.moveTo(r * 0.18, -r * 0.7);
      c.quadraticCurveTo(r * 0.88, -r * 0.5, r * 0.78, r * 0.1);
      c.quadraticCurveTo(r * 0.38, -r * 0.14, r * 0.18, -r * 0.7);
      c.closePath();
    }, accent, ink, 1.05);
    shape(ctx, r, (c) => {
      c.moveTo(-r * 0.62, r * 0.64);
      c.quadraticCurveTo(-r * 0.42, -r * 0.1, r * 0.12, -r * 0.56);
      c.quadraticCurveTo(-r * 0.18, r * 0.34, -r * 0.62, r * 0.64);
      c.closePath();
    }, light, ink, 1);
    shape(ctx, r, (c) => circle(c, -r * 0.2, r * 0.1, r * 0.56), accent, ink, 1.25);
    shape(ctx, r, (c) => circle(c, -r * 0.2, r * 0.1, r * 0.42), main, ink, 1);
    shape(ctx, r, (c) => circle(c, -r * 0.08, r * 0.02, r * 0.34), ink, ink, 0.9);
    for (let i = 0; i < 5; i++) {
      const a = -2.4 + i * 0.5;
      dot(ctx, -r * 0.2 + Math.cos(a) * r * 0.68, r * 0.1 + Math.sin(a) * r * 0.68, r * 0.055, light, ink);
    }
    shape(ctx, r, (c) => star(c, -r * 0.44, -r * 0.44, r * 0.16, r * 0.07, 4), light, ink, 0.55);
  }
}

/* ------------------------------------------------------------------ */
/* Run effects behind the body                                         */
/* ------------------------------------------------------------------ */

function drawRun(ctx: CanvasRenderingContext2D, r: number, main: string, accent: string, ink: string, runTime: number, phase: number): void {
  const rise = ((runTime * 0.25 + phase * 0.1) % 1) * r * 0.4;
  for (let i = 0; i < 3; i++) {
    const y = r * 0.86 - rise - i * r * 0.26;
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.72 - i * r * 0.08, y);
      c.quadraticCurveTo(-r * 0.2, y - r * 0.12, r * 0.22, y);
    }, i % 2 ? accent : main, 1.1);
  }
  shape(ctx, r, (c) => circle(c, -r * 0.74, r * 0.66 - rise * 0.4, r * 0.075), accent, ink, 0.6);
  shape(ctx, r, (c) => circle(c, r * 0.72, r * 0.42 + rise * 0.3, r * 0.06), main, ink, 0.6);
}

/* ------------------------------------------------------------------ */
/* Public entry                                                        */
/* ------------------------------------------------------------------ */

export function drawWave6Character(
  ctx: CanvasRenderingContext2D,
  category: Wave6Category | string,
  form: string,
  palette: Palette,
  ink: string,
  radius: number,
  time: number,
  reduced: boolean,
  phase: number,
  options: Wave6DrawOptions = {},
): void {
  const r = Math.max(4, radius);
  const t = reduced ? 0 : time;
  const light = palette[0] ?? '#f4f1ec';
  const main = palette[1] ?? '#888888';
  const accent = palette[2] ?? '#ffd166';
  const p: Palette = [light, main, accent, ink];

  if (!reduced && typeof options.runTime === 'number') {
    drawRun(ctx, r, main, accent, ink, options.runTime, phase);
  }

  ctx.save();
  const bob = reduced ? 0 : Math.sin(t * 2.2 + phase) * r * 0.045;
  const sway = reduced ? 0 : Math.sin(t * 1.6 + phase) * r * 0.04;
  ctx.translate(sway * 0.5, bob);
  ctx.rotate(reduced ? 0 : (sway / Math.max(12, r)) * 0.35);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (category === 'volcano') drawVolcano(ctx, form, p, ink, r);
  else if (category === 'arcade') drawArcade(ctx, form, p, ink, r);
  else if (category === 'desert') drawDesert(ctx, form, p, ink, r);
  else if (category === 'knight') drawKnight(ctx, form, p, ink, r);
  else if (category === 'jungle') drawJungle(ctx, form, p, ink, r);
  else if (category === 'clock_tower') drawClockTower(ctx, form, p, ink, r);
  else if (category === 'dream') drawDream(ctx, form, p, ink, r);
  else if (category === 'puzzle') drawPuzzle(ctx, form, p, ink, r);
  else if (category === 'night_market') drawNightMarket(ctx, form, p, ink, r);
  else drawFireworks(ctx, form, p, ink, r);
  ctx.restore();
}
