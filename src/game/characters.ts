/**
 * PASS D: real character skins for the five themed crates.
 *
 * Every crate skin is drawn by code in layers: glow, back parts, body,
 * face/detail and outline. No image files, so every size (48 px icon, detail
 * preview, run and loot wheel) stays sharp and works inside an iOS wrapper.
 *
 * Idle motion is smooth and deterministic. Reduce Motion freezes it to a
 * clean still without removing the character.
 */

import type { CrateId, CrateTier } from './crates';
import { drawWave2Character } from './charactersWave2';
import { drawWave3Character } from './charactersWave3';
import { drawWave4Character, isWave4Category } from './charactersWave4';
import { drawWave5Character, isWave5Category } from './charactersWave5';
import { drawWave6Character, isWave6Category } from './charactersWave6';

export interface CharacterSpec {
  category: CrateId;
  form: string;
  /** light, main, accent, extra... (crate colours) */
  palette: readonly string[];
  /** Outline colour. Defaults to palette[3] for Wave 1 skins. */
  ink?: string;
  tier: CrateTier;
  effects?: readonly string[];
}

export interface CharacterArtOptions {
  reducedMotion?: boolean;
  tilt?: number;
  pulse?: number;
  /** Seconds since the run started (drives Wave 3 run effects behind the body). */
  runTime?: number;
}

/* ------------------------------------------------------------------ */
/* Colour helpers                                                      */
/* ------------------------------------------------------------------ */

function rgbOf(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function mix(a: string, b: string, t: number): string {
  const ca = rgbOf(a);
  const cb = rgbOf(b);
  const k = Math.max(0, Math.min(1, t));
  const to = (x: number, y: number): string => Math.round(x + (y - x) * k).toString(16).padStart(2, '0');
  return `#${to(ca[0], cb[0])}${to(ca[1], cb[1])}${to(ca[2], cb[2])}`;
}

const WHITE = '#ffffff';
const INK = '#111827';

/** Aura gradients cached per context, skin and exact radius (same coordinates as before). */
const auraGradients = new WeakMap<CanvasRenderingContext2D, WeakMap<CharacterSpec, Map<number, CanvasGradient>>>();

function auraGradient(ctx: CanvasRenderingContext2D, spec: CharacterSpec, r: number): CanvasGradient {
  let bySpec = auraGradients.get(ctx);
  if (!bySpec) {
    bySpec = new WeakMap();
    auraGradients.set(ctx, bySpec);
  }
  let byR = bySpec.get(spec);
  if (!byR) {
    byR = new Map();
    bySpec.set(spec, byR);
  }
  let g = byR.get(r);
  if (!g) {
    const secret = spec.tier === 'secret';
    const legendary = spec.tier === 'legendary';
    const p = spec.palette;
    const glowR = r * (secret ? 1.9 : legendary ? 1.55 : 1.32);
    g = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, glowR);
    if (secret) {
      g.addColorStop(0, rgba('#ff5cf4', 0.42));
      g.addColorStop(0.36, rgba('#22d3ee', 0.24));
      g.addColorStop(0.68, rgba('#fde047', 0.12));
      g.addColorStop(1, 'rgba(0,0,0,0)');
    } else if (legendary) {
      g.addColorStop(0, rgba(p[2], 0.42));
      g.addColorStop(0.45, rgba(p[2], 0.17));
      g.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      g.addColorStop(0, rgba(p[2], 0.25));
      g.addColorStop(1, 'rgba(0,0,0,0)');
    }
    if (byR.size >= 64) byR.clear();
    byR.set(r, g);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Shape helpers                                                       */
/* ------------------------------------------------------------------ */

type PathFn = (ctx: CanvasRenderingContext2D) => void;

function stroke(ctx: CanvasRenderingContext2D, r: number, color: string, width = 1): void {
  ctx.lineWidth = Math.max(1.3, r * 0.115 * width);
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

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number): void {
  ctx.moveTo(x + rad, y);
  ctx.arc(x, y, rad, 0, Math.PI * 2);
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2);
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

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  star(ctx, 0, 0, size, size * 0.34, 4);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function hashPhase(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1000;
  return (h / 1000) * Math.PI * 2;
}

/* ------------------------------------------------------------------ */
/* Shared face parts                                                   */
/* ------------------------------------------------------------------ */

function eyes(
  ctx: CanvasRenderingContext2D,
  _r: number,
  x1: number,
  x2: number,
  y: number,
  size: number,
  grow: string,
  options: { blink?: boolean; shine?: boolean } = {},
): void {
  const blink = options.blink && !(options as { still?: boolean }).still;
  for (const x of [x1, x2]) {
    if (blink) {
      ctx.beginPath();
      rrect(ctx, x - size * 0.82, y - size * 0.16, size * 1.64, size * 0.34, size * 0.16);
      ctx.fillStyle = grow === 'black' ? INK : grow;
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, size, size * 1.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = grow === 'black' ? INK : grow;
    ctx.fill();
    if (options.shine !== false) {
      ctx.beginPath();
      ctx.arc(x - size * 0.28, y - size * 0.34, Math.max(0.8, size * 0.32), 0, Math.PI * 2);
      ctx.fillStyle = WHITE;
      ctx.fill();
    }
  }
}

function bigAlienEyes(ctx: CanvasRenderingContext2D, _r: number, x1: number, x2: number, y: number, size: number, shine = WHITE): void {
  for (const x of [x1, x2]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(x < 0 ? 0.22 : -0.22);
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.82, size * 1.32, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#0b1020';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-size * 0.2, -size * 0.46, size * 0.24, size * 0.34, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = shine;
    ctx.fill();
    ctx.restore();
  }
}

function smile(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, w: number, color: string, open = false): void {
  ctx.beginPath();
  if (open) {
    ctx.moveTo(x - w, y - w * 0.15);
    ctx.quadraticCurveTo(x, y + w * 0.95, x + w, y - w * 0.15);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    stroke(ctx, r, '#3b0a0a', 0.65);
  } else {
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x, y + w * 0.72, x + w, y);
    stroke(ctx, r, color, 1);
  }
}

/* ------------------------------------------------------------------ */
/* Aura, glow and particles                                            */
/* ------------------------------------------------------------------ */

function drawAura(ctx: CanvasRenderingContext2D, spec: CharacterSpec, r: number, t: number, reduced: boolean): void {
  const p = spec.palette;
  const secret = spec.tier === 'secret';
  const legendary = spec.tier === 'legendary';
  const glowR = r * (secret ? 1.9 : legendary ? 1.55 : 1.32);
  const g = auraGradient(ctx, spec, r);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, glowR, 0, Math.PI * 2);
  ctx.fill();

  if (secret) {
    const spin = reduced ? 0.35 : t * 0.55;
    ctx.lineWidth = Math.max(1.2, r * 0.07);
    for (let i = 0; i < 2; i++) {
      ctx.strokeStyle = i === 0 ? rgba('#ff8af5', 0.55) : rgba('#5eead4', 0.42);
      ctx.setLineDash(i === 0 ? [r * 0.65, r * 0.42] : [r * 0.35, r * 0.55]);
      ctx.lineDashOffset = (i === 0 ? -1 : 1) * spin * r * 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * (1.7 + i * 0.28), r * (1.34 + i * 0.2), spin * (i === 0 ? 0.4 : -0.3), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Soft prismatic crescent behind the character.
    ctx.strokeStyle = rgba('#fde047', 0.36);
    ctx.lineWidth = Math.max(1.4, r * 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.38, spin * 0.6, spin * 0.6 + 1.3);
    ctx.stroke();
  } else if (legendary) {
    const spin = reduced ? 0.3 : t * 0.4;
    ctx.strokeStyle = rgba(p[2], 0.5);
    ctx.lineWidth = Math.max(1.2, r * 0.08);
    ctx.setLineDash([r * 0.5, r * 0.5]);
    ctx.lineDashOffset = -spin * r * 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, spec: CharacterSpec, r: number, t: number, reduced: boolean, phase: number): void {
  const secret = spec.tier === 'secret';
  const legendary = spec.tier === 'legendary';
  const epic = spec.tier === 'epic';
  const rare = spec.tier === 'rare';
  const count = secret ? 14 : legendary ? 8 : epic ? 5 : rare ? 3 : 2;
  const p = spec.palette;
  const colors = secret ? ['#ff8af5', '#67e8f9', '#fde047', '#ffffff'] : legendary ? [p[2], p[0], '#ffffff'] : [p[2], p[0]];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (secret ? (reduced ? 0.4 : t * 0.32) : 0) + phase * 0.3;
    const orbit = r * (1.34 + ((i * 7) % 5) * 0.07);
    const x = Math.cos(a) * orbit;
    const y = Math.sin(a) * orbit * 0.82 + (reduced ? 0 : Math.sin(t * 1.4 + i * 1.7) * r * 0.07);
    const size = r * (secret ? 0.1 : legendary ? 0.085 : 0.065) * (0.75 + ((i * 3) % 4) * 0.13);
    const color = colors[i % colors.length];
    if (secret || (legendary && i % 3 === 0)) {
      sparkle(ctx, x, y, size * 1.55, color);
    } else {
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  if (secret && !reduced) {
    const pulse = 0.75 + Math.sin(t * 1.8 + phase) * 0.25;
    ctx.globalAlpha = 0.5 * pulse;
    for (let i = 0; i < 4; i++) {
      const a = phase + i * (Math.PI / 2) + t * 0.18;
      sparkle(ctx, Math.cos(a) * r * 1.82, Math.sin(a) * r * 1.6, r * 0.12, '#ffffff');
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Spaceships                                                          */
/* ------------------------------------------------------------------ */

function drawShip(ctx: CanvasRenderingContext2D, form: string, p: readonly string[], r: number, t: number, reduced: boolean): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const ink = p[3];
  const flame = reduced ? 1 : 0.8 + Math.sin(t * 9) * 0.2;
  const bob = reduced ? 0 : Math.sin(t * 2.1) * r * 0.04;

  const thruster = (x: number, y: number, w: number, h: number, color = accent): void => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    fillShape(ctx, r, (c) => poly(c, [[x - w, y], [x + w, y], [x + Math.sin(t * 7) * w * 0.2, y + h * flame]]), color, rgba(color, 0.8), 0.4);
    ctx.restore();
  };
  const porthole = (x: number, y: number, rad: number): void => {
    fillShape(ctx, r, (c) => circle(c, x, y, rad), ink, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, x, y, rad * 0.62), light, ink, 0.5);
  };

  if (form === 'rocket') {
    // Fins behind body.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.42, r * 0.25], [-r * 0.92, r * 0.75], [-r * 0.42, r * 0.68]]), accent, ink);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.42, r * 0.25], [r * 0.92, r * 0.75], [r * 0.42, r * 0.68]]), accent, ink);
    thruster(-r * 0.25, r * 0.72, r * 0.16, r * 0.45);
    thruster(r * 0.25, r * 0.72, r * 0.16, r * 0.45);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 1.05);
      c.quadraticCurveTo(r * 0.58, -r * 0.42, r * 0.48, r * 0.52);
      c.quadraticCurveTo(0, r * 0.78, -r * 0.48, r * 0.52);
      c.quadraticCurveTo(-r * 0.58, -r * 0.42, 0, -r * 1.05);
      c.closePath();
    }, main, ink);
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 1.05], [r * 0.3, -r * 0.45], [-r * 0.3, -r * 0.45]]), light, ink, 0.85);
    ctx.beginPath();
    rrect(ctx, -r * 0.4, r * 0.18, r * 0.8, r * 0.2, r * 0.08);
    ctx.fillStyle = accent;
    ctx.fill();
    stroke(ctx, r, ink, 0.7);
    porthole(0, -r * 0.12, r * 0.24);
  } else if (form === 'saucer') {
    // Beam below.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createLinearGradient(0, r * 0.1, 0, r * 1.2);
    beam.addColorStop(0, rgba(accent, 0.48));
    beam.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = beam;
    ctx.beginPath();
    poly(ctx, [[-r * 0.55, r * 0.16], [r * 0.55, r * 0.16], [r * 1.02, r * 1.2], [-r * 1.02, r * 1.2]]);
    ctx.fill();
    ctx.restore();
    fillShape(ctx, r, (c) => ellipse(c, 0, 0.08 * r, r * 1.08, r * 0.34), main, ink);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.56, -r * 0.02);
      c.quadraticCurveTo(-r * 0.46, -r * 0.78, 0, -r * 0.8);
      c.quadraticCurveTo(r * 0.46, -r * 0.78, r * 0.56, -r * 0.02);
      c.closePath();
    }, light, ink);
    for (let i = -2; i <= 2; i++) {
      fillShape(ctx, r, (c) => circle(c, i * r * 0.34, r * 0.1, r * 0.09), i === 0 ? accent : light, ink, 0.45);
    }
    // Alien pilot silhouette in the dome.
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.28, r * 0.17), mix(accent, ink, 0.15), ink, 0.5);
    ctx.beginPath();
    circle(ctx, -r * 0.055, -r * 0.3, r * 0.035);
    circle(ctx, r * 0.055, -r * 0.3, r * 0.035);
    ctx.fillStyle = light;
    ctx.fill();
  } else if (form === 'jet') {
    // Swept wings.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.2, -r * 0.08], [-r * 1.12, r * 0.48], [-r * 0.34, r * 0.5]]), accent, ink);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.2, -r * 0.08], [r * 1.12, r * 0.48], [r * 0.34, r * 0.5]]), accent, ink);
    thruster(-r * 0.18, r * 0.62, r * 0.13, r * 0.36);
    thruster(r * 0.18, r * 0.62, r * 0.13, r * 0.36);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 1.02);
      c.quadraticCurveTo(r * 0.38, -r * 0.35, r * 0.28, r * 0.7);
      c.lineTo(-r * 0.28, r * 0.7);
      c.quadraticCurveTo(-r * 0.38, -r * 0.35, 0, -r * 1.02);
      c.closePath();
    }, main, ink);
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.32, r * 0.18, r * 0.28), light, ink, 0.65);
    ctx.beginPath();
    rrect(ctx, -r * 0.06, -r * 0.94, r * 0.12, r * 1.6, r * 0.04);
    ctx.fillStyle = accent;
    ctx.fill();
    stroke(ctx, r, ink, 0.4);
  } else if (form === 'fighter') {
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.25, -r * 0.05], [-r * 1.05, r * 0.12], [-r * 0.9, r * 0.42], [-r * 0.28, r * 0.35]]), main, ink);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.25, -r * 0.05], [r * 1.05, r * 0.12], [r * 0.9, r * 0.42], [r * 0.28, r * 0.35]]), main, ink);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.7, r * 0.12], [-r * 0.7, r * 0.52], [-r * 0.55, r * 0.52], [-r * 0.55, r * 0.24]]), accent, ink, 0.75);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.7, r * 0.12], [r * 0.7, r * 0.52], [r * 0.55, r * 0.52], [r * 0.55, r * 0.24]]), accent, ink, 0.75);
    thruster(-r * 0.2, r * 0.72, r * 0.12, r * 0.3, light);
    thruster(r * 0.2, r * 0.72, r * 0.12, r * 0.3, light);
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 1.08], [r * 0.42, -r * 0.2], [r * 0.34, r * 0.7], [-r * 0.34, r * 0.7], [-r * 0.42, -r * 0.2]]), accent, ink);
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.28, r * 0.19, r * 0.33), light, ink, 0.7);
    porthole(0, r * 0.32, r * 0.12);
  } else if (form === 'cruiser') {
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.38, -r * 0.35], [-r * 0.98, r * 0.2], [-r * 0.88, r * 0.62], [-r * 0.38, r * 0.5]]), mix(main, light, 0.2), ink);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.38, -r * 0.35], [r * 0.98, r * 0.2], [r * 0.88, r * 0.62], [r * 0.38, r * 0.5]]), mix(main, light, 0.2), ink);
    for (const x of [-0.72, 0.72]) {
      fillShape(ctx, r, (c) => rrect(c, x * r - r * 0.13, r * 0.34, r * 0.26, r * 0.5, r * 0.1), accent, ink, 0.75);
      thruster(x * r, r * 0.84, r * 0.11, r * 0.34, light);
    }
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 1.02);
      c.quadraticCurveTo(r * 0.48, -r * 0.52, r * 0.42, r * 0.62);
      c.lineTo(-r * 0.42, r * 0.62);
      c.quadraticCurveTo(-r * 0.48, -r * 0.52, 0, -r * 1.02);
      c.closePath();
    }, main, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.2, -r * 0.48, r * 0.4, r * 0.3, r * 0.1), light, ink, 0.65);
    porthole(0, r * 0.12, r * 0.13);
    porthole(0, r * 0.42, r * 0.1);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.06, -r * 1.02], [0, -r * 1.28], [r * 0.06, -r * 1.02]]), accent, ink, 0.7);
  } else if (form === 'battleship') {
    // Wide armored hull.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.3, -r * 0.55], [-r * 1.2, -r * 0.05], [-r * 1.08, r * 0.46], [-r * 0.32, r * 0.62]]), main, ink);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.3, -r * 0.55], [r * 1.2, -r * 0.05], [r * 1.08, r * 0.46], [r * 0.32, r * 0.62]]), main, ink);
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => poly(c, [[side * r * 0.86, -r * 0.1], [side * r * 1.05, -r * 0.32], [side * r * 1.08, -r * 0.02]]), accent, ink, 0.7);
      fillShape(ctx, r, (c) => rrect(c, side * r * 0.66 - r * 0.09, r * 0.1, r * 0.18, r * 0.42, r * 0.06), accent, ink, 0.65);
      thruster(side * r * 0.5, r * 0.74, r * 0.14, r * 0.32, light);
    }
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 1.08], [r * 0.46, -r * 0.42], [r * 0.5, r * 0.68], [-r * 0.5, r * 0.68], [-r * 0.46, -r * 0.42]]), darken(main, ink), ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.26, -r * 0.62, r * 0.52, r * 0.22, r * 0.08), accent, ink, 0.65);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.3, -r * 0.9, r * 0.6, r * 0.2, r * 0.08), light, ink, 0.65);
    for (let i = -1; i <= 1; i++) porthole(i * r * 0.24, r * 0.2, r * 0.09);
    // Crown fin.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.2, -r * 0.9], [-r * 0.12, -r * 1.26], [0, -r * 1.02], [r * 0.12, -r * 1.26], [r * 0.2, -r * 0.9]]), accent, ink, 0.7);
  } else if (form === 'phoenix') {
    // Flame-feather wings.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const y = -r * 0.42 + i * r * 0.34;
        const len = r * (1.03 - i * 0.12);
        fillShape(ctx, r, (c) => {
          c.moveTo(side * r * 0.22, y);
          c.quadraticCurveTo(side * len, y - r * 0.32, side * len, y + r * 0.08);
          c.quadraticCurveTo(side * len * 0.72, y + r * 0.4, side * r * 0.22, y + r * 0.24);
          c.closePath();
        }, i === 1 ? light : accent, ink, 0.85);
      }
    }
    thruster(0, r * 0.66, r * 0.2, r * 0.52, accent);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 1.02);
      c.quadraticCurveTo(r * 0.42, -r * 0.38, r * 0.34, r * 0.62);
      c.quadraticCurveTo(0, r * 0.82, -r * 0.34, r * 0.62);
      c.quadraticCurveTo(-r * 0.42, -r * 0.38, 0, -r * 1.02);
      c.closePath();
    }, main, ink);
    // Beak and eye.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.16, -r * 0.76], [0, -r * 1.16], [r * 0.16, -r * 0.76], [0, -r * 0.6]]), accent, ink, 0.75);
    ctx.beginPath();
    circle(ctx, 0, -r * 0.16, r * 0.2);
    ctx.fillStyle = light;
    ctx.fill();
    stroke(ctx, r, ink, 0.65);
    ctx.beginPath();
    circle(ctx, 0, -r * 0.16, r * 0.09);
    ctx.fillStyle = ink;
    ctx.fill();
  } else {
    // voidstar: secret black-hole mothership.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const coreR = r * 0.64;
    const hole = ctx.createRadialGradient(0, 0, coreR * 0.15, 0, 0, coreR * 1.25);
    hole.addColorStop(0, '#05020f');
    hole.addColorStop(0.55, '#0b0618');
    hole.addColorStop(0.72, rgba('#ff5cf4', 0.65));
    hole.addColorStop(0.9, rgba('#22d3ee', 0.5));
    hole.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hole;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Spiked ship ring.
    ctx.save();
    ctx.rotate(reduced ? 0.2 : t * 0.28);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      fillShape(ctx, r, (c) => poly(c, [[r * 0.68, -r * 0.16], [r * 1.16, 0], [r * 0.68, r * 0.16]]), i % 2 === 0 ? accent : main, ink, 0.75);
      ctx.restore();
    }
    ctx.restore();
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.86, r * 0.5, -0.35), 'rgba(0,0,0,0.55)', ink, 0.9);
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.74, r * 0.36, 0.35), rgba('#ff5cf4', 0.34), '#ff8af5', 0.75);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.42), '#070312', '#f5d0fe', 0.9);
    // Glowing eye inside the void.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.24, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fillStyle = rgba('#67e8f9', 0.88);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.07, 0, Math.PI * 2);
    ctx.fillStyle = WHITE;
    ctx.fill();
    ctx.restore();
  }
  void bob;
}

function darken(color: string, ink: string): string {
  return mix(color, ink, 0.28);
}

/* ------------------------------------------------------------------ */
/* Animals                                                             */
/* ------------------------------------------------------------------ */

function drawAnimal(ctx: CanvasRenderingContext2D, form: string, p: readonly string[], r: number, t: number, reduced: boolean): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const ink = p[3];
  const phase = hashPhase(form);
  const blink = !reduced && ((t * 0.45 + phase) % 1) < 0.055;
  const tailWag = reduced ? 0 : Math.sin(t * 2.6 + phase) * 0.3;

  const earTri = (x: number, dir: number, color = main): void => {
    fillShape(ctx, r, (c) => poly(c, [[x, -r * 0.42], [x + dir * r * 0.32, -r * 1.02], [x + dir * r * 0.5, -r * 0.34]]), color, ink);
    fillShape(ctx, r, (c) => poly(c, [[x + dir * r * 0.1, -r * 0.52], [x + dir * r * 0.3, -r * 0.86], [x + dir * r * 0.38, -r * 0.46]]), accent, ink, 0.45);
  };
  const earRound = (x: number, rad: number, color = main): void => {
    fillShape(ctx, r, (c) => circle(c, x, -r * 0.66, rad), color, ink);
    fillShape(ctx, r, (c) => circle(c, x, -r * 0.66, rad * 0.58), accent, ink, 0.45);
  };
  const body = (): void => {
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.62, r * 0.58, r * 0.46), main, ink);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.68, r * 0.34, r * 0.28), light, ink, 0.45);
  };
  const head = (color = main, fillLight = true): void => {
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.12, r * 0.78, r * 0.68), color, ink);
    if (fillLight) fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.1, r * 0.46, r * 0.34), light, ink, 0.45);
  };

  if (form === 'cat') {
    body();
    // Tail.
    ctx.beginPath();
    ctx.moveTo(r * 0.45, r * 0.64);
    ctx.quadraticCurveTo(r * 0.98, r * 0.45 + tailWag * r * 0.2, r * 0.88, r * 0.06 + tailWag * r * 0.25);
    stroke(ctx, r, ink, 2.2);
    ctx.strokeStyle = main;
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.stroke();
    earTri(-r * 0.46, -1);
    earTri(r * 0.46, 1);
    head();
    // Tabby stripes.
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * r * 0.22, -r * 0.66);
      ctx.lineTo(i * r * 0.16, -r * 0.44);
      stroke(ctx, r, accent, 1.4);
    }
    eyes(ctx, r, -r * 0.28, r * 0.28, -r * 0.12, r * 0.12, ink, { blink });
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.12], [r * 0.08, r * 0.12], [0, r * 0.22]]), accent, ink, 0.5);
    smile(ctx, r, 0, r * 0.28, r * 0.16, ink, true);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(side * r * 0.26, r * 0.18 + i * r * 0.08);
        ctx.lineTo(side * r * 0.66, r * 0.1 + i * r * 0.16);
        stroke(ctx, r, ink, 0.55);
      }
    }
  } else if (form === 'dog') {
    body();
    ctx.beginPath();
    ctx.moveTo(r * 0.42, r * 0.55);
    ctx.quadraticCurveTo(r * 0.94, r * 0.36 + tailWag * r * 0.2, r * 0.9, r * 0.02);
    stroke(ctx, r, ink, 2);
    ctx.strokeStyle = main;
    ctx.lineWidth = Math.max(1, r * 0.13);
    ctx.stroke();
    head();
    // Floppy ears.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.76, -r * 0.16, r * 0.24, r * 0.46, 0.28), accent, ink);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.76, -r * 0.16, r * 0.24, r * 0.46, -0.28), accent, ink);
    // Face patch.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.28, -r * 0.26, r * 0.24, r * 0.2, -0.2), accent, ink, 0.45);
    eyes(ctx, r, -r * 0.28, r * 0.28, -r * 0.14, r * 0.11, ink, { blink });
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.18, r * 0.16, r * 0.12), ink, ink, 0.5);
    // Tongue.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.34, r * 0.09, r * 0.13), '#fb7185', ink, 0.45);
  } else if (form === 'chick') {
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.28, r * 0.74, r * 0.68), main, ink);
    // Tuft.
    for (let i = -1; i <= 1; i++) {
      fillShape(ctx, r, (c) => poly(c, [[i * r * 0.14, -r * 0.34], [i * r * 0.26, -r * 0.76], [i * r * 0.06, -r * 0.4]]), accent, ink, 0.6);
    }
    // Wings.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.68, r * 0.22, r * 0.2, r * 0.34, 0.35 + tailWag * 0.15), accent, ink, 0.8);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.68, r * 0.22, r * 0.2, r * 0.34, -0.35 - tailWag * 0.15), accent, ink, 0.8);
    // Belly.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.46, r * 0.4, r * 0.34), light, ink, 0.45);
    eyes(ctx, r, -r * 0.24, r * 0.24, r * 0.06, r * 0.105, ink, { blink });
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.13, r * 0.22], [r * 0.13, r * 0.22], [0, r * 0.4]]), '#fb923c', ink, 0.55);
    // Feet.
    for (const x of [-0.24, 0.24]) {
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(x * r, r * 0.9);
        ctx.lineTo((x + i * 0.08) * r, r * 1.04);
        stroke(ctx, r, accent, 0.9);
      }
    }
  } else if (form === 'redpanda') {
    // Striped tail behind.
    for (let i = 0; i < 4; i++) {
      fillShape(ctx, r, (c) => ellipse(c, r * (0.68 + i * 0.13), r * (0.52 - i * 0.13) + tailWag * r * 0.08 * i, r * 0.22, r * 0.18, -0.35), i % 2 === 0 ? accent : main, ink, 0.7);
    }
    body();
    earRound(-r * 0.56, r * 0.24, accent);
    earRound(r * 0.56, r * 0.24, accent);
    head(main, false);
    // White cheek and eyebrow patches.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.44, r * 0.14, r * 0.3, r * 0.28, 0.2), light, ink, 0.4);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.44, r * 0.14, r * 0.3, r * 0.28, -0.2), light, ink, 0.4);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.18, r * 0.3, r * 0.24), light, ink, 0.4);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.28, -r * 0.32, r * 0.17, r * 0.1, -0.2), light, ink, 0.35);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.28, -r * 0.32, r * 0.17, r * 0.1, 0.2), light, ink, 0.35);
    eyes(ctx, r, -r * 0.27, r * 0.27, -r * 0.08, r * 0.095, ink, { blink });
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.22, r * 0.1, r * 0.08), ink, ink, 0.4);
    smile(ctx, r, 0, r * 0.32, r * 0.12, ink);
  } else if (form === 'bunny') {
    body();
    // Tall ears.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.rotate(side * (0.12 + tailWag * 0.06));
      fillShape(ctx, r, (c) => ellipse(c, side * r * 0.28, -r * 0.84, r * 0.2, r * 0.5), main, ink);
      fillShape(ctx, r, (c) => ellipse(c, side * r * 0.28, -r * 0.82, r * 0.1, r * 0.34), '#f9a8d4', ink, 0.35);
      ctx.restore();
    }
    head('#ffffff', false);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.14, r * 0.46, r * 0.38), '#ffffff', ink, 0.5);
    eyes(ctx, r, -r * 0.27, r * 0.27, -r * 0.08, r * 0.095, ink, { blink });
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.09, r * 0.14], [r * 0.09, r * 0.14], [0, r * 0.25]]), accent, ink, 0.5);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(side * r * 0.2, r * 0.2 + i * r * 0.07);
        ctx.lineTo(side * r * 0.64, r * 0.12 + i * r * 0.16);
        stroke(ctx, r, ink, 0.5);
      }
    }
    // Fluffy tail.
    fillShape(ctx, r, (c) => circle(c, r * 0.64, r * 0.72, r * 0.2), '#ffffff', ink);
  } else if (form === 'lion') {
    // Mane behind.
    ctx.save();
    ctx.translate(0, -r * 0.12);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (reduced ? 0 : Math.sin(t * 1.2) * 0.02);
      fillShape(ctx, r, (c) => circle(c, Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.8, r * 0.38), i % 2 === 0 ? accent : mix(accent, main, 0.35), ink, 0.9);
    }
    ctx.restore();
    body();
    earRound(-r * 0.5, r * 0.2);
    earRound(r * 0.5, r * 0.2);
    head(main, false);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.18, r * 0.44, r * 0.34), light, ink, 0.5);
    eyes(ctx, r, -r * 0.27, r * 0.27, -r * 0.1, r * 0.1, ink, { blink });
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.11, r * 0.12], [r * 0.11, r * 0.12], [0, r * 0.25]]), ink, ink, 0.5);
    smile(ctx, r, 0, r * 0.34, r * 0.16, ink);
  } else if (form === 'bear') {
    body();
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => ellipse(c, side * r * 0.66, r * 0.5, r * 0.22, r * 0.34, side * -0.25), main, ink);
      fillShape(ctx, r, (c) => ellipse(c, side * r * 0.18, r * 0.98, r * 0.26, r * 0.15), main, ink, 0.8);
    }
    earRound(-r * 0.56, r * 0.25);
    earRound(r * 0.56, r * 0.25);
    head(main, false);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.18, r * 0.42, r * 0.32), light, ink, 0.5);
    eyes(ctx, r, -r * 0.28, r * 0.28, -r * 0.12, r * 0.1, ink, { blink });
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.15, r * 0.11), ink, ink, 0.5);
    smile(ctx, r, 0, r * 0.34, r * 0.15, ink);
  } else if (form === 'fox') {
    // Flaming fan of tails behind.
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(r * 0.35, r * 0.45);
      ctx.rotate(0.45 + i * 0.42 + tailWag * 0.12);
      fillShape(ctx, r, (c) => {
        c.moveTo(0, 0);
        c.quadraticCurveTo(r * 0.34, -r * 0.44, r * 0.94, -r * 0.36);
        c.quadraticCurveTo(r * 0.58, r * 0.2, 0, 0);
      }, i === 1 ? accent : main, ink, 0.85);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.7, -r * 0.26, r * 0.16, r * 0.12, -0.2), light, ink, 0.35);
      ctx.restore();
    }
    body();
    earTri(-r * 0.46, -1, main);
    earTri(r * 0.46, 1, main);
    head(main, false);
    // White cheeks and snout.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.64, -r * 0.04], [-r * 0.22, r * 0.04], [-r * 0.34, r * 0.48], [-r * 0.7, r * 0.22]]), light, ink, 0.45);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.64, -r * 0.04], [r * 0.22, r * 0.04], [r * 0.34, r * 0.48], [r * 0.7, r * 0.22]]), light, ink, 0.45);
    fillShape(ctx, r, (c) => poly(c, [[0, r * 0.08], [r * 0.24, r * 0.3], [0, r * 0.56], [-r * 0.24, r * 0.3]]), light, ink, 0.5);
    eyes(ctx, r, -r * 0.28, r * 0.28, -r * 0.1, r * 0.1, ink, { blink });
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.42, r * 0.11, r * 0.09), ink, ink, 0.45);
  } else if (form === 'unicorn') {
    body();
    // Rainbow mane.
    const mane = ['#f472b6', '#fbbf24', '#4ade80', '#38bdf8', '#a78bfa'];
    for (let i = 0; i < mane.length; i++) {
      const a = 0.2 + i * 0.4 + (reduced ? 0 : Math.sin(t * 1.5) * 0.04);
      fillShape(ctx, r, (c) => ellipse(c, Math.cos(a) * r * 0.84, -r * 0.34 + Math.sin(a) * r * 0.4, r * 0.2, r * 0.34, a), mane[i]!, ink, 0.65);
    }
    earTri(-r * 0.42, -1, '#ffffff');
    earTri(r * 0.42, 1, '#ffffff');
    head('#ffffff', false);
    // Horn.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.16, -r * 0.64], [0, -r * 1.18], [r * 0.16, -r * 0.64]]), accent, ink);
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-r * (0.12 - i * 0.04), -r * (0.74 + i * 0.16));
      ctx.lineTo(r * (0.12 - i * 0.04), -r * (0.78 + i * 0.16));
      stroke(ctx, r, ink, 0.45);
    }
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.22, r * 0.32, r * 0.27), '#fce7f3', ink, 0.45);
    eyes(ctx, r, -r * 0.3, r * 0.3, -r * 0.08, r * 0.12, ink, { blink });
    smile(ctx, r, 0, r * 0.34, r * 0.15, ink);
    // Sparkle on cheek.
    sparkle(ctx, r * 0.48, -r * 0.3, r * 0.14, '#fde047');
  } else {
    // whale (secret).
    // Tail fluke.
    ctx.save();
    ctx.translate(r * 0.78, r * 0.18);
    ctx.rotate(reduced ? 0 : Math.sin(t * 1.7) * 0.12);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, 0);
      c.quadraticCurveTo(r * 0.34, -r * 0.46, r * 0.72, -r * 0.38);
      c.quadraticCurveTo(r * 0.44, -r * 0.06, r * 0.72, r * 0.26);
      c.quadraticCurveTo(r * 0.34, r * 0.34, 0, 0);
    }, main, ink);
    ctx.restore();
    // Big whale body.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 1.02, r * 0.02);
      c.quadraticCurveTo(-r * 0.72, -r * 0.82, r * 0.18, -r * 0.6);
      c.quadraticCurveTo(r * 0.98, -r * 0.42, r * 0.86, r * 0.26);
      c.quadraticCurveTo(r * 0.56, r * 0.72, -r * 0.18, r * 0.66);
      c.quadraticCurveTo(-r * 0.82, r * 0.62, -r * 1.02, r * 0.02);
      c.closePath();
    }, main, ink);
    // Belly.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.86, r * 0.18);
      c.quadraticCurveTo(-r * 0.2, r * 0.84, r * 0.62, r * 0.36);
      c.quadraticCurveTo(r * 0.1, r * 0.52, -r * 0.42, r * 0.34);
      c.closePath();
    }, light, ink, 0.55);
    // Flipper.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.1, r * 0.48, r * 0.34, r * 0.16, 0.42 + tailWag * 0.12), accent, ink);
    // Eye.
    ctx.beginPath();
    circle(ctx, -r * 0.52, -r * 0.02, r * 0.11);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-r * 0.56, -r * 0.06, r * 0.04, 0, Math.PI * 2);
    ctx.fillStyle = WHITE;
    ctx.fill();
    // Smile.
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, r * 0.2);
    ctx.quadraticCurveTo(-r * 0.42, r * 0.38, -r * 0.18, r * 0.24);
    stroke(ctx, r, ink, 0.85);
    // Aurora spray from the blowhole.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const colors = ['#5eead4', '#67e8f9', '#f0abfc', '#fde047'];
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.strokeStyle = colors[i]!;
      ctx.lineWidth = Math.max(1, r * 0.09);
      ctx.lineCap = 'round';
      const sway = reduced ? 0 : Math.sin(t * 1.6 + i) * r * 0.08;
      ctx.moveTo(-r * 0.28 + i * r * 0.12, -r * 0.56);
      ctx.quadraticCurveTo(-r * 0.36 + i * r * 0.18 + sway, -r * 0.94, -r * 0.08 + i * r * 0.16, -r * 1.08);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Aliens                                                              */
/* ------------------------------------------------------------------ */

function drawAlien(ctx: CanvasRenderingContext2D, form: string, p: readonly string[], r: number, t: number, reduced: boolean): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const ink = p[3];
  const phase = hashPhase(form);
  const wobble = reduced ? 0 : Math.sin(t * 2.3 + phase) * 0.05;

  if (form === 'slime') {
    // Drippy green blob.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.98, r * 0.54);
      c.quadraticCurveTo(-r * 1.08, -r * 0.3, -r * 0.42, -r * 0.72);
      c.quadraticCurveTo(0, -r * 0.98, r * 0.46, -r * 0.68);
      c.quadraticCurveTo(r * 1.06, -r * 0.24, r * 0.96, r * 0.52);
      c.quadraticCurveTo(r * 0.6, r * 0.86, r * 0.2, r * 0.62);
      c.quadraticCurveTo(-r * 0.22, r * 0.94, -r * 0.56, r * 0.64);
      c.quadraticCurveTo(-r * 0.78, r * 0.8, -r * 0.98, r * 0.54);
      c.closePath();
    }, main, ink);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.34, -r * 0.36, r * 0.22, r * 0.12, -0.5), rgba('#ffffff', 0.65), rgba('#ffffff', 0.3), 0.3);
    bigAlienEyes(ctx, r, -r * 0.32, r * 0.32, -r * 0.08, r * 0.17);
    smile(ctx, r, 0, r * 0.28, r * 0.2, ink, true);
    // Little bubbles.
    ctx.beginPath();
    circle(ctx, r * 0.62, -r * 0.5, r * 0.12);
    circle(ctx, r * 0.82, -r * 0.18, r * 0.07);
    ctx.fillStyle = rgba(accent, 0.7);
    ctx.fill();
  } else if (form === 'martian') {
    // Antennae.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.24, -r * 0.66);
      ctx.quadraticCurveTo(side * r * 0.46, -r * 1.06, side * r * 0.3, -r * 1.18);
      stroke(ctx, r, ink, 1.2);
      fillShape(ctx, r, (c) => circle(c, side * r * 0.3, -r * 1.18, r * 0.13), accent, ink, 0.65);
    }
    // Arms.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.72, r * 0.34 + wobble * r, r * 0.24, r * 0.42, 0.6), main, ink, 0.85);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.72, r * 0.34 - wobble * r, r * 0.24, r * 0.42, -0.6), main, ink, 0.85);
    // Body + head.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.38, r * 0.5, r * 0.44), main, ink);
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.22, r * 0.62, r * 0.8), main, ink);
    bigAlienEyes(ctx, r, -r * 0.24, r * 0.24, -r * 0.22, r * 0.17);
    ctx.beginPath();
    ctx.moveTo(-r * 0.16, r * 0.12);
    ctx.quadraticCurveTo(0, r * 0.24, r * 0.16, r * 0.12);
    stroke(ctx, r, ink, 0.8);
  } else if (form === 'tentacle') {
    // Tentacles behind.
    for (let i = 0; i < 4; i++) {
      const x = (-0.54 + i * 0.36) * r;
      const sway = wobble * r * (i % 2 === 0 ? 1 : -1);
      ctx.beginPath();
      ctx.moveTo(x, r * 0.3);
      ctx.quadraticCurveTo(x + sway * 1.6, r * 0.7, x + sway, r * 1.04);
      stroke(ctx, r, ink, 2.3);
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(1, r * 0.17);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + sway, r * 1.04, r * 0.07, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    // Domed head.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.8, r * 0.2);
      c.quadraticCurveTo(-r * 0.84, -r * 0.72, 0, -r * 0.92);
      c.quadraticCurveTo(r * 0.84, -r * 0.72, r * 0.8, r * 0.2);
      c.quadraticCurveTo(r * 0.4, r * 0.5, 0, r * 0.44);
      c.quadraticCurveTo(-r * 0.4, r * 0.5, -r * 0.8, r * 0.2);
      c.closePath();
    }, main, ink);
    // Spots.
    for (const [x, y, s] of [[-0.48, -0.36, 0.13], [0.46, -0.44, 0.1], [0.22, -0.7, 0.08]]) {
      fillShape(ctx, r, (c) => circle(c, x * r, y * r, s * r), accent, ink, 0.4);
    }
    bigAlienEyes(ctx, r, -r * 0.28, r * 0.28, -r * 0.16, r * 0.18);
    smile(ctx, r, 0, r * 0.18, r * 0.18, ink, true);
  } else if (form === 'threeeye') {
    // Antenna.
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.lineTo(0, -r * 1.16);
    stroke(ctx, r, ink, 1.2);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 1.2, r * 0.12), accent, ink, 0.65);
    // Shoulders / body.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.65, r * 0.74, r * 0.38), main, ink);
    // Tall head.
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.12, r * 0.68, r * 0.7), main, ink);
    // Three eyes.
    for (const [x, y] of [[-0.34, -0.14], [0.34, -0.14], [0, -0.46]]) {
      fillShape(ctx, r, (c) => circle(c, x * r, y * r, r * 0.17), ink, ink, 0.5);
      ctx.beginPath();
      ctx.arc(x * r - r * 0.05, y * r - r * 0.05, r * 0.055, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, r * 0.28);
    ctx.quadraticCurveTo(0, r * 0.42, r * 0.2, r * 0.28);
    stroke(ctx, r, ink, 0.9);
  } else if (form === 'squid') {
    // Tentacles.
    for (let i = 0; i < 5; i++) {
      const x = (-0.52 + i * 0.26) * r;
      const sway = wobble * r * (i % 2 === 0 ? 1.3 : -1.1);
      ctx.beginPath();
      ctx.moveTo(x, r * 0.26);
      ctx.bezierCurveTo(x - sway, r * 0.56, x + sway * 1.6, r * 0.82, x + sway, r * 1.12);
      stroke(ctx, r, ink, 2.1);
      ctx.strokeStyle = i % 2 === 0 ? main : accent;
      ctx.lineWidth = Math.max(1, r * 0.14);
      ctx.stroke();
    }
    // Mantle.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.62, r * 0.3);
      c.quadraticCurveTo(-r * 0.7, -r * 0.42, 0, -r * 1.05);
      c.quadraticCurveTo(r * 0.7, -r * 0.42, r * 0.62, r * 0.3);
      c.quadraticCurveTo(0, r * 0.5, -r * 0.62, r * 0.3);
      c.closePath();
    }, main, ink);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.26, -r * 0.44, r * 0.16, r * 0.26, -0.35), light, ink, 0.45);
    bigAlienEyes(ctx, r, -r * 0.3, r * 0.3, r * 0.06, r * 0.17);
    // Frill.
    for (let i = -1; i <= 1; i++) {
      fillShape(ctx, r, (c) => ellipse(c, i * r * 0.24, r * 0.34, r * 0.12, r * 0.18, i * 0.3), accent, ink, 0.5);
    }
  } else if (form === 'mantis') {
    // Antennae.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.18, -r * 0.56);
      ctx.quadraticCurveTo(side * r * 0.56, -r * 0.96, side * r * 0.42, -r * 1.14);
      stroke(ctx, r, ink, 1.1);
    }
    // Body segments.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.48, r * 0.36, r * 0.56), main, ink);
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, r * (0.3 + i * 0.36));
      ctx.quadraticCurveTo(0, r * (0.42 + i * 0.36), r * 0.25, r * (0.3 + i * 0.36));
      stroke(ctx, r, ink, 0.7);
    }
    // Scythe arms.
    for (const side of [-1, 1]) {
      const swing = reduced ? 0 : Math.sin(t * 2 + phase + (side > 0 ? 0.4 : 0)) * 0.06;
      ctx.save();
      ctx.translate(side * r * 0.36, r * 0.18);
      ctx.rotate(side * (0.5 + swing));
      fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.12], [r * 0.62, -r * 0.32], [r * 0.4, r * 0.06], [0, r * 0.12]]), accent, ink, 0.85);
      ctx.restore();
    }
    // Triangular head.
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.82], [r * 0.66, -r * 0.08], [0, r * 0.28], [-r * 0.66, -r * 0.08]]), main, ink);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.3, -r * 0.22, r * 0.16, r * 0.22, side * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(side * r * 0.34, -r * 0.28, r * 0.055, 0, Math.PI * 2);
      ctx.fillStyle = light;
      ctx.fill();
    }
  } else if (form === 'grey') {
    // Crystal shard shoulders.
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => poly(c, [[side * r * 0.52, r * 0.38], [side * r * 0.96, r * 0.52], [side * r * 0.62, r * 0.78]]), accent, ink, 0.75);
    }
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.66, r * 0.34, r * 0.46), main, ink);
    // Classic grey head with big dark eyes.
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.16, r * 0.7, r * 0.78), main, ink);
    bigAlienEyes(ctx, r, -r * 0.3, r * 0.3, -r * 0.22, r * 0.24, '#a5f3fc');
    fillShape(ctx, r, (c) => poly(c, [[0, r * 0.3], [r * 0.16, r * 0.5], [0, r * 0.72], [-r * 0.16, r * 0.5]]), light, ink, 0.65);
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, r * 0.34);
    ctx.quadraticCurveTo(0, r * 0.4, r * 0.12, r * 0.34);
    stroke(ctx, r, ink, 0.6);
  } else if (form === 'brain') {
    // Stem + body.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.62, r * 0.36, r * 0.32), main, ink);
    // Brain lobes.
    const lobes: [number, number, number][] = [[-0.42, -0.28, 0.36], [0.42, -0.28, 0.36], [0, -0.52, 0.4], [-0.22, 0.02, 0.34], [0.22, 0.02, 0.34]];
    for (const [x, y, s] of lobes) fillShape(ctx, r, (c) => circle(c, x * r, y * r, s * r), main, ink);
    // Squiggles.
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1, r * 0.055);
    for (const [x, y, sx, sy] of [[-0.38, -0.3, 0.25, 0.2], [0.38, -0.3, -0.25, 0.2], [0, -0.55, 0.22, -0.18], [0, 0.05, 0.2, -0.16]]) {
      ctx.beginPath();
      ctx.moveTo((x - sx) * r, (y - sy) * r);
      ctx.quadraticCurveTo(x * r, (y + sy * 1.4) * r, (x + sx) * r, (y + sy * 0.6) * r);
      ctx.stroke();
    }
    // Eyes and antenna.
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.88);
    ctx.lineTo(0, -r * 1.2);
    stroke(ctx, r, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 1.22, r * 0.11), accent, ink, 0.6);
    bigAlienEyes(ctx, r, -r * 0.3, r * 0.3, r * 0.28, r * 0.15);
  } else if (form === 'overlord') {
    // Cape.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.72, r * 0.08], [r * 0.72, r * 0.08], [r * 0.96, r * 1.02], [0, r * 0.78], [-r * 0.96, r * 1.02]]), accent, ink);
    // Armor shoulders.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.74, r * 0.2, r * 0.34, r * 0.26, -0.25), main, ink);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.74, r * 0.2, r * 0.34, r * 0.26, 0.25), main, ink);
    // Horned helmet.
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => poly(c, [[side * r * 0.36, -r * 0.42], [side * r * 0.86, -r * 0.94], [side * r * 0.62, -r * 0.26]]), light, ink);
    }
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.12, r * 0.62, r * 0.6), darkenAccent(main, ink), ink);
    // Glowing visor eyes.
    for (const x of [-0.26, 0.26]) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.ellipse(x * r, -r * 0.16, r * 0.16, r * 0.09, x < 0 ? 0.25 : -0.25, 0, Math.PI * 2);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.restore();
    }
    fillShape(ctx, r, (c) => rrect(c, -r * 0.26, r * 0.26, r * 0.52, r * 0.34, r * 0.1), accent, ink, 0.75);
    ctx.beginPath();
    circle(ctx, 0, r * 0.43, r * 0.09);
    ctx.fillStyle = light;
    ctx.fill();
  } else {
    // queen (secret): many-eyed alien empress with crown and tentacle robe.
    // Tentacle skirt.
    for (let i = 0; i < 6; i++) {
      const x = (-0.66 + i * 0.264) * r;
      const sway = wobble * r * (i % 2 === 0 ? 1 : -1);
      ctx.beginPath();
      ctx.moveTo(x, r * 0.34);
      ctx.quadraticCurveTo(x + sway * 1.4, r * 0.8, x + sway * 0.8, r * 1.1);
      stroke(ctx, r, ink, 2.2);
      ctx.strokeStyle = i % 2 === 0 ? main : accent;
      ctx.lineWidth = Math.max(1, r * 0.16);
      ctx.stroke();
    }
    // Robe shoulders.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.72, r * 0.62);
      c.lineTo(-r * 0.5, r * 0.02);
      c.quadraticCurveTo(0, -r * 0.16, r * 0.5, r * 0.02);
      c.lineTo(r * 0.72, r * 0.62);
      c.quadraticCurveTo(0, r * 0.82, -r * 0.72, r * 0.62);
      c.closePath();
    }, main, ink);
    // Crown.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.46, -r * 0.54], [-r * 0.58, -r * 1.08], [-r * 0.26, -r * 0.82], [0, -r * 1.22], [r * 0.26, -r * 0.82], [r * 0.58, -r * 1.08], [r * 0.46, -r * 0.54]]), '#fde047', ink);
    for (const [x, y] of [[-0.34, -0.78], [0, -0.92], [0.34, -0.78]]) {
      fillShape(ctx, r, (c) => circle(c, x * r, y * r, r * 0.07), accent, ink, 0.4);
    }
    // Head.
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.18, r * 0.56, r * 0.58), light, ink);
    // Main eyes + two extra small eyes.
    bigAlienEyes(ctx, r, -r * 0.24, r * 0.24, -r * 0.22, r * 0.17, '#f0abfc');
    for (const [x, y] of [[-0.34, -0.46], [0.34, -0.46]]) {
      fillShape(ctx, r, (c) => circle(c, x * r, y * r, r * 0.09), accent, ink, 0.55);
      ctx.beginPath();
      ctx.arc(x * r, y * r, r * 0.045, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
    }
    smile(ctx, r, 0, r * 0.14, r * 0.13, ink);
    // Chest gem.
    fillShape(ctx, r, (c) => poly(c, [[0, r * 0.26], [r * 0.15, r * 0.44], [0, r * 0.62], [-r * 0.15, r * 0.44]]), '#fde047', ink, 0.65);
  }
}

function darkenAccent(main: string, ink: string): string {
  return mix(main, ink, 0.35);
}

/* ------------------------------------------------------------------ */
/* Cars                                                                */
/* ------------------------------------------------------------------ */

function drawCar(ctx: CanvasRenderingContext2D, form: string, p: readonly string[], r: number, t: number, reduced: boolean): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const ink = p[3];
  const phase = hashPhase(form);
  const bounce = reduced ? 0 : Math.sin(t * 6 + phase) * r * 0.012;
  const wheelSpin = reduced ? 0 : t * 5;

  const wheel = (x: number, y: number, rad: number, rim = light): void => {
    fillShape(ctx, r, (c) => circle(c, x, y, rad), '#111827', ink);
    fillShape(ctx, r, (c) => circle(c, x, y, rad * 0.58), rim, ink, 0.45);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(wheelSpin);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * rad * 0.52, Math.sin(a) * rad * 0.52);
    }
    ctx.lineWidth = Math.max(1, rad * 0.16);
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.restore();
    fillShape(ctx, r, (c) => circle(c, x, y, rad * 0.16), ink, ink, 0.3);
  };
  const glass = (pts: readonly (readonly [number, number])[]): void => {
    fillShape(ctx, r, (c) => poly(c, pts), light, ink, 0.75);
  };
  const bodyShape = (pts: readonly (readonly [number, number])[]): void => {
    fillShape(ctx, r, (c) => poly(c, pts), main, ink);
  };

  ctx.save();
  ctx.translate(0, bounce);
  // Ground shadow/underglow.
  if (form === 'drift') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.76, r * 0.94, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = rgba(accent, 0.5);
    ctx.fill();
    ctx.restore();
  }

  if (form === 'coupe') {
    bodyShape([[-r * 0.94, r * 0.34], [-r * 0.84, -r * 0.08], [-r * 0.36, -r * 0.14], [-r * 0.14, -r * 0.58], [r * 0.34, -r * 0.58], [r * 0.62, -r * 0.12], [r * 0.94, r * 0.02], [r * 0.9, r * 0.34]]);
    glass([[-r * 0.24, -r * 0.12], [-r * 0.08, -r * 0.46], [r * 0.28, -r * 0.46], [r * 0.46, -r * 0.12]]);
    ctx.beginPath();
    rrect(ctx, -r * 0.7, r * 0.08, r * 0.3, r * 0.1, r * 0.05);
    ctx.fillStyle = light;
    ctx.fill();
    fillShape(ctx, r, (c) => circle(c, r * 0.84, r * 0.14, r * 0.09), accent, ink, 0.5);
    wheel(-r * 0.56, r * 0.48, r * 0.26);
    wheel(r * 0.56, r * 0.48, r * 0.26);
  } else if (form === 'buggy') {
    // Roll cage.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.62, r * 0.16);
      c.lineTo(-r * 0.42, -r * 0.66);
      c.lineTo(r * 0.34, -r * 0.66);
      c.lineTo(r * 0.62, r * 0.16);
      c.lineTo(r * 0.42, r * 0.16);
      c.lineTo(r * 0.24, -r * 0.42);
      c.lineTo(-r * 0.26, -r * 0.42);
      c.lineTo(-r * 0.42, r * 0.16);
      c.closePath();
    }, accent, ink, 0.8);
    bodyShape([[-r * 0.9, r * 0.28], [-r * 0.7, -r * 0.04], [r * 0.56, -r * 0.04], [r * 0.94, r * 0.12], [r * 0.88, r * 0.36], [-r * 0.86, r * 0.36]]);
    // Driver silhouette.
    fillShape(ctx, r, (c) => circle(c, -r * 0.04, -r * 0.28, r * 0.16), ink, ink, 0.4);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.18, -r * 0.16, r * 0.28, r * 0.16, r * 0.06), accent, ink, 0.4);
    fillShape(ctx, r, (c) => circle(c, r * 0.86, r * 0.14, r * 0.09), light, ink, 0.5);
    wheel(-r * 0.62, r * 0.5, r * 0.32, accent);
    wheel(r * 0.58, r * 0.5, r * 0.32, accent);
  } else if (form === 'taxi') {
    // Roof sign.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.28, -r * 0.86, r * 0.56, r * 0.24, r * 0.08), light, ink, 0.75);
    ctx.beginPath();
    rrect(ctx, -r * 0.2, -r * 0.8, r * 0.16, r * 0.12, r * 0.03);
    ctx.fillStyle = '#111827';
    ctx.fill();
    bodyShape([[-r * 0.94, r * 0.32], [-r * 0.88, -r * 0.12], [-r * 0.52, -r * 0.18], [-r * 0.3, -r * 0.62], [r * 0.42, -r * 0.62], [r * 0.68, -r * 0.16], [r * 0.94, r * 0.04], [r * 0.9, r * 0.32]]);
    glass([[-r * 0.22, -r * 0.18], [-r * 0.1, -r * 0.5], [r * 0.22, -r * 0.5], [r * 0.38, -r * 0.18]]);
    glass([[r * 0.46, -r * 0.18], [r * 0.34, -r * 0.5], [r * 0.44, -r * 0.5], [r * 0.62, -r * 0.18]]);
    // Checker stripe.
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.rect(-r * 0.84 + i * r * 0.22, r * 0.06, r * 0.11, r * 0.11);
      ctx.fillStyle = i % 2 === 0 ? ink : light;
      ctx.fill();
    }
    fillShape(ctx, r, (c) => circle(c, r * 0.84, r * 0.16, r * 0.09), accent, ink, 0.5);
    wheel(-r * 0.56, r * 0.48, r * 0.26);
    wheel(r * 0.56, r * 0.48, r * 0.26);
  } else if (form === 'rally') {
    // Spoiler.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.94, -r * 0.42, r * 0.34, r * 0.12, r * 0.04), accent, ink, 0.75);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.78, -r * 0.38, r * 0.1, r * 0.24, r * 0.03), ink, ink, 0.3);
    bodyShape([[-r * 0.94, r * 0.32], [-r * 0.88, -r * 0.14], [-r * 0.58, -r * 0.22], [-r * 0.34, -r * 0.66], [r * 0.36, -r * 0.66], [r * 0.64, -r * 0.2], [r * 0.94, r * 0.04], [r * 0.9, r * 0.32]]);
    glass([[-r * 0.26, -r * 0.22], [-r * 0.12, -r * 0.54], [r * 0.18, -r * 0.54], [r * 0.36, -r * 0.22]]);
    // Racing stripes.
    ctx.beginPath();
    rrect(ctx, -r * 0.86, r * 0.04, r * 1.66, r * 0.1, r * 0.04);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.beginPath();
    rrect(ctx, -r * 0.86, r * 0.02, r * 0.2, r * 0.14, r * 0.02);
    ctx.fillStyle = light;
    ctx.fill();
    fillShape(ctx, r, (c) => circle(c, r * 0.84, r * 0.16, r * 0.09), accent, ink, 0.5);
    wheel(-r * 0.56, r * 0.48, r * 0.27);
    wheel(r * 0.56, r * 0.48, r * 0.27);
  } else if (form === 'hotrod') {
    // Exposed engine + exhaust.
    fillShape(ctx, r, (c) => rrect(c, r * 0.18, -r * 0.48, r * 0.42, r * 0.28, r * 0.06), accent, ink, 0.75);
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(r * (0.3 + i * 0.18), -r * 0.48);
      ctx.lineTo(r * (0.3 + i * 0.18), -r * 0.72);
      stroke(ctx, r, ink, 1.3);
      ctx.strokeStyle = light;
      ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.stroke();
    }
    bodyShape([[-r * 0.98, r * 0.3], [-r * 0.94, -r * 0.04], [-r * 0.44, -r * 0.12], [-r * 0.24, -r * 0.58], [r * 0.1, -r * 0.58], [r * 0.24, -r * 0.12], [r * 0.88, -r * 0.06], [r * 0.98, r * 0.14], [r * 0.88, r * 0.32]]);
    glass([[-r * 0.18, -r * 0.12], [-r * 0.08, -r * 0.48], [r * 0.06, -r * 0.48], [r * 0.16, -r * 0.12]]);
    ctx.beginPath();
    rrect(ctx, -r * 0.86, r * 0.06, r * 1.66, r * 0.09, r * 0.04);
    ctx.fillStyle = accent;
    ctx.fill();
    fillShape(ctx, r, (c) => circle(c, r * 0.84, r * 0.16, r * 0.09), light, ink, 0.5);
    wheel(-r * 0.62, r * 0.48, r * 0.28);
    wheel(r * 0.56, r * 0.48, r * 0.28);
  } else if (form === 'drift') {
    bodyShape([[-r * 0.98, r * 0.3], [-r * 0.9, -r * 0.06], [-r * 0.38, -r * 0.16], [-r * 0.12, -r * 0.54], [r * 0.32, -r * 0.54], [r * 0.68, -r * 0.1], [r * 0.98, r * 0.04], [r * 0.88, r * 0.32]]);
    glass([[-r * 0.22, -r * 0.18], [-r * 0.04, -r * 0.44], [r * 0.24, -r * 0.44], [r * 0.5, -r * 0.18]]);
    // Neon stripe.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    rrect(ctx, -r * 0.86, r * 0.06, r * 1.66, r * 0.08, r * 0.04);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.restore();
    fillShape(ctx, r, (c) => circle(c, r * 0.86, r * 0.16, r * 0.085), accent, ink, 0.5);
    wheel(-r * 0.56, r * 0.48, r * 0.26);
    wheel(r * 0.56, r * 0.48, r * 0.26);
  } else if (form === 'monster') {
    // Huge wheels.
    wheel(-r * 0.58, r * 0.4, r * 0.42, accent);
    wheel(r * 0.58, r * 0.4, r * 0.42, accent);
    // High chassis.
    bodyShape([[-r * 0.96, r * 0.06], [-r * 0.86, -r * 0.42], [-r * 0.44, -r * 0.5], [-r * 0.26, -r * 0.92], [r * 0.32, -r * 0.92], [r * 0.58, -r * 0.48], [r * 0.94, -r * 0.3], [r * 0.96, r * 0.06]]);
    glass([[-r * 0.2, -r * 0.48], [-r * 0.1, -r * 0.8], [r * 0.24, -r * 0.8], [r * 0.42, -r * 0.48]]);
    // Flame decal.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.74, r * 0.02], [-r * 0.4, -r * 0.2], [-r * 0.44, -r * 0.02], [-r * 0.2, -r * 0.14], [-r * 0.34, r * 0.02]]), accent, ink, 0.55);
    fillShape(ctx, r, (c) => circle(c, r * 0.84, -r * 0.22, r * 0.09), light, ink, 0.5);
  } else if (form === 'gt') {
    bodyShape([[-r * 0.98, r * 0.32], [-r * 0.92, -r * 0.04], [-r * 0.46, -r * 0.16], [-r * 0.14, -r * 0.5], [r * 0.36, -r * 0.5], [r * 0.72, -r * 0.1], [r * 0.99, r * 0.02], [r * 0.9, r * 0.32]]);
    glass([[-r * 0.2, -r * 0.18], [-r * 0.04, -r * 0.42], [r * 0.28, -r * 0.42], [r * 0.54, -r * 0.18]]);
    // Gold shine.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    rrect(ctx, -r * 0.88, r * 0.02, r * 1.72, r * 0.07, r * 0.04);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.restore();
    fillShape(ctx, r, (c) => circle(c, r * 0.86, r * 0.14, r * 0.085), accent, ink, 0.5);
    wheel(-r * 0.56, r * 0.48, r * 0.25, accent);
    wheel(r * 0.56, r * 0.48, r * 0.25, accent);
  } else if (form === 'titan') {
    // Big armored racer.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.98, -r * 0.3, r * 0.34, r * 0.2, r * 0.04), accent, ink, 0.8);
    bodyShape([[-r * 0.98, r * 0.34], [-r * 0.9, -r * 0.12], [-r * 0.44, -r * 0.2], [-r * 0.2, -r * 0.68], [r * 0.36, -r * 0.68], [r * 0.64, -r * 0.18], [r * 0.99, r * 0.02], [r * 0.88, r * 0.34]]);
    glass([[-r * 0.18, -r * 0.22], [-r * 0.06, -r * 0.56], [r * 0.26, -r * 0.56], [r * 0.48, -r * 0.22]]);
    // Exhaust flames.
    if (!reduced) {
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const len = r * (0.38 + Math.sin(t * 10 + i) * 0.08);
        fillShape(ctx, r, (c) => poly(c, [[-r * 0.9, r * (-0.12 + i * 0.12)], [-r * 0.9 - len, r * (-0.06 + i * 0.12)], [-r * 0.9, r * (i * 0.12)]]), i % 2 === 0 ? accent : light, rgba(accent, 0.9), 0.3);
        ctx.restore();
      }
    }
    fillShape(ctx, r, (c) => circle(c, r * 0.86, r * 0.16, r * 0.09), light, ink, 0.5);
    wheel(-r * 0.58, r * 0.5, r * 0.28, accent);
    wheel(r * 0.56, r * 0.5, r * 0.28, accent);
  } else {
    // phantom: secret ghost hypercar.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const ghost = ctx.createRadialGradient(-r * 0.5, 0, r * 0.1, -r * 0.8, 0, r * 1.2);
    ghost.addColorStop(0, rgba('#22d3ee', 0.35));
    ghost.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ghost;
    ctx.beginPath();
    ctx.ellipse(-r * 0.5, 0, r * 1.2, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    bodyShape([[-r * 0.98, r * 0.32], [-r * 0.94, -r * 0.04], [-r * 0.46, -r * 0.16], [-r * 0.2, -r * 0.54], [r * 0.3, -r * 0.54], [r * 0.62, -r * 0.12], [r * 0.99, r * 0.02], [r * 0.9, r * 0.32]]);
    glass([[-r * 0.2, -r * 0.18], [-r * 0.08, -r * 0.44], [r * 0.24, -r * 0.44], [r * 0.48, -r * 0.18]]);
    // Glowing cyan energy lines.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    rrect(ctx, -r * 0.86, r * 0.02, r * 1.7, r * 0.07, r * 0.04);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 0.1);
    ctx.lineTo(r * 0.66, -r * 0.12);
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.stroke();
    ctx.restore();
    fillShape(ctx, r, (c) => circle(c, r * 0.88, r * 0.14, r * 0.08), accent, ink, 0.5);
    // Ghostly wheels.
    for (const x of [-r * 0.56, r * 0.56]) {
      ctx.save();
      ctx.globalAlpha = 0.86;
      wheel(x, r * 0.48, r * 0.25, accent);
      ctx.restore();
    }
    // Trailing wisps.
    if (!reduced) {
      for (let i = 0; i < 3; i++) {
        const a = t * 1.8 + i * 2.1;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = rgba('#22d3ee', 0.34 - i * 0.07);
        ctx.beginPath();
        ctx.ellipse(-r * (0.86 + i * 0.16), Math.sin(a) * r * 0.28, r * 0.22, r * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Christmas                                                           */
/* ------------------------------------------------------------------ */

function drawChristmas(ctx: CanvasRenderingContext2D, form: string, p: readonly string[], r: number, t: number, reduced: boolean): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const ink = p[3];
  const phase = hashPhase(form);
  const blink = !reduced && ((t * 0.42 + phase) % 1) < 0.05;
  const sway = reduced ? 0 : Math.sin(t * 1.9 + phase) * 0.04;

  const snowDot = (x: number, y: number, rad: number, color = WHITE): void => {
    fillShape(ctx, r, (c) => circle(c, x, y, rad), color, ink, 0.45);
  };
  const holly = (x: number, y: number): void => {
    fillShape(ctx, r, (c) => ellipse(c, x - r * 0.12, y, r * 0.16, r * 0.09, -0.5), '#16a34a', ink, 0.45);
    fillShape(ctx, r, (c) => ellipse(c, x + r * 0.12, y, r * 0.16, r * 0.09, 0.5), '#16a34a', ink, 0.45);
    fillShape(ctx, r, (c) => circle(c, x, y + r * 0.04, r * 0.09), '#ef4444', ink, 0.45);
  };

  if (form === 'snowman') {
    // Snow body.
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.52, r * 0.62), light, ink);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.22, r * 0.52), light, ink);
    // Scarf.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.1, r * 1.0, r * 0.2, r * 0.08), main, ink, 0.8);
    fillShape(ctx, r, (c) => rrect(c, r * 0.22, r * 0.18, r * 0.18, r * 0.46, r * 0.06), main, ink, 0.75);
    // Twig arms.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.52, r * 0.18);
      ctx.lineTo(side * r * 0.94, r * 0.02 + sway * r);
      ctx.moveTo(side * r * 0.74, r * 0.09);
      ctx.lineTo(side * r * 0.82, r * -0.14);
      stroke(ctx, r, ink, 1.2);
    }
    // Top hat.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.38, -r * 0.88, r * 0.76, r * 0.18, r * 0.06), ink, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.28, -r * 1.32, r * 0.56, r * 0.5, r * 0.07), ink, ink, 0.6);
    ctx.beginPath();
    rrect(ctx, -r * 0.28, -r * 1.02, r * 0.56, r * 0.12, r * 0.03);
    ctx.fillStyle = accent;
    ctx.fill();
    // Face.
    snowDot(-r * 0.16, -r * 0.3, r * 0.075, ink);
    snowDot(r * 0.16, -r * 0.3, r * 0.075, ink);
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.22], [r * 0.34, -r * 0.12], [0, -r * 0.08]]), accent, ink, 0.6);
    for (let i = 0; i < 4; i++) snowDot(-r * 0.18 + i * r * 0.12, -r * 0.18 + (i % 2) * r * 0.08, r * 0.035, ink);
    smile(ctx, r, 0, -r * 0.02, r * 0.1, ink);
    // Buttons.
    for (let i = 0; i < 3; i++) snowDot(0, r * 0.36 + i * r * 0.2, r * 0.065, ink);
    void blink;
  } else if (form === 'gingerbread') {
    // Limbs.
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => rrect(c, side * r * 0.56 - r * 0.16, -r * 0.16, r * 0.32, r * 0.44, r * 0.16), main, ink);
      fillShape(ctx, r, (c) => rrect(c, side * r * 0.22 - r * 0.17, r * 0.62, r * 0.34, r * 0.44, r * 0.16), main, ink);
    }
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.38, r * 0.44), main, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.38, -r * 0.06, r * 0.76, r * 0.68, r * 0.22), main, ink);
    // Icing.
    ctx.strokeStyle = light;
    ctx.lineWidth = Math.max(1.4, r * 0.1);
    ctx.beginPath();
    ctx.arc(0, -r * 0.38, r * 0.38, 0.15, Math.PI - 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, -r * 0.1);
    ctx.quadraticCurveTo(-r * 0.7, r * 0.02, -r * 0.62, r * 0.24);
    ctx.moveTo(r * 0.4, -r * 0.1);
    ctx.quadraticCurveTo(r * 0.7, r * 0.02, r * 0.62, r * 0.24);
    ctx.stroke();
    // Face.
    for (const x of [-r * 0.15, r * 0.15]) snowDot(x, -r * 0.42, r * 0.07, ink);
    smile(ctx, r, 0, -r * 0.26, r * 0.12, ink);
    holly(r * 0.18, -r * 0.76);
    // Buttons.
    for (let i = 0; i < 3; i++) snowDot(0, r * 0.1 + i * r * 0.16, r * 0.06, accent);
  } else if (form === 'elf') {
    // Legs + shoes.
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => rrect(c, side * r * 0.24 - r * 0.13, r * 0.5, r * 0.26, r * 0.4, r * 0.1), main, ink);
      fillShape(ctx, r, (c) => ellipse(c, side * r * 0.28, r * 0.94, r * 0.2, r * 0.11), accent, ink);
    }
    // Tunic.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.46, -r * 0.02], [r * 0.46, -r * 0.02], [r * 0.62, r * 0.58], [-r * 0.62, r * 0.58]]), main, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.3, r * 0.48, r * 0.12, r * 0.05), accent, ink, 0.65);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.47, r * 0.48, r * 0.12, r * 0.05), '#fde047', ink, 0.65);
    // Head.
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.36, r * 0.44), '#ffe4c4', ink);
    // Pointy ears.
    for (const side of [-1, 1]) fillShape(ctx, r, (c) => poly(c, [[side * r * 0.36, -r * 0.36], [side * r * 0.82, -r * 0.5], [side * r * 0.38, -r * 0.16]]), '#ffe4c4', ink, 0.8);
    // Hat.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.46, -r * 0.62], [r * 0.44, -r * 0.62], [r * 0.32, -r * 1.06], [r * 0.72, -r * 1.18], [r * 0.3, -r * 1.24]]), main, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.52, -r * 0.7, r * 1.04, r * 0.16, r * 0.08), accent, ink, 0.75);
    snowDot(r * 0.72, -r * 1.18, r * 0.11, '#fde047');
    eyes(ctx, r, -r * 0.15, r * 0.15, -r * 0.36, r * 0.075, ink, { blink });
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.22, r * 0.09, r * 0.07), '#fb7185', ink, 0.4);
    smile(ctx, r, 0, -r * 0.14, r * 0.11, ink);
    void sway;
  } else if (form === 'reindeer' || form === 'rudolph') {
    // Antlers.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.24, -r * 0.64);
      ctx.lineTo(side * r * 0.36, -r * 1.14);
      ctx.moveTo(side * r * 0.3, -r * 0.88);
      ctx.lineTo(side * r * 0.64, -r * 1.02);
      ctx.moveTo(side * r * 0.34, -r * 1.02);
      ctx.lineTo(side * r * 0.1, -r * 1.2);
      stroke(ctx, r, ink, 1.8);
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1, r * 0.09);
      ctx.stroke();
    }
    // Ears.
    for (const side of [-1, 1]) fillShape(ctx, r, (c) => ellipse(c, side * r * 0.64, -r * 0.22, r * 0.24, r * 0.13, side * -0.3), main, ink, 0.85);
    // Head.
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.06, r * 0.6, r * 0.62), main, ink);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.28, r * 0.34, r * 0.26), light, ink, 0.75);
    // Eyes.
    eyes(ctx, r, -r * 0.24, r * 0.24, -r * 0.16, r * 0.085, ink, { blink });
    // Nose.
    if (form === 'rudolph') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.arc(0, r * 0.26, r * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = rgba('#ef4444', 0.42);
      ctx.fill();
      ctx.restore();
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.26, r * 0.13), '#ef4444', ink, 0.65);
    } else {
      fillShape(ctx, r, (c) => circle(c, 0, r * 0.26, r * 0.11), ink, ink, 0.5);
    }
    // Scarf on Rudolph.
    if (form === 'rudolph') fillShape(ctx, r, (c) => rrect(c, -r * 0.46, r * 0.56, r * 0.92, r * 0.18, r * 0.08), '#16a34a', ink, 0.75);
  } else if (form === 'toy') {
    // Legs.
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => rrect(c, side * r * 0.22 - r * 0.13, r * 0.42, r * 0.26, r * 0.48, r * 0.08), accent, ink);
      fillShape(ctx, r, (c) => rrect(c, side * r * 0.24 - r * 0.17, r * 0.84, r * 0.34, r * 0.16, r * 0.07), ink, ink, 0.5);
    }
    // Red coat.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.42, -r * 0.04, r * 0.84, r * 0.56, r * 0.14), main, ink);
    for (let i = 0; i < 3; i++) snowDot(0, r * 0.1 + i * r * 0.13, r * 0.055, '#fde047');
    ctx.beginPath();
    rrect(ctx, r * 0.2, r * 0.05, r * 0.2, r * 0.34, r * 0.03);
    ctx.fillStyle = accent;
    ctx.fill();
    stroke(ctx, r, ink, 0.55);
    // Arms.
    for (const side of [-1, 1]) fillShape(ctx, r, (c) => rrect(c, side * r * 0.46 - r * 0.1, r * 0.0, r * 0.2, r * 0.42, r * 0.09), main, ink);
    // Head.
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.34, r * 0.36), '#ffe4c4', ink);
    fillShape(ctx, r, (c) => circle(c, -r * 0.16, -r * 0.28, r * 0.075), '#fb7185', ink, 0.35);
    fillShape(ctx, r, (c) => circle(c, r * 0.16, -r * 0.28, r * 0.075), '#fb7185', ink, 0.35);
    eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.4, r * 0.06, ink, { blink });
    // Tall hat + plume.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 1.1, r * 0.68, r * 0.5, r * 0.07), ink, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.42, -r * 0.68, r * 0.84, r * 0.14, r * 0.06), accent, ink, 0.7);
    ctx.beginPath();
    rrect(ctx, -r * 0.06, -r * 0.96, r * 0.12, r * 0.26, r * 0.04);
    ctx.fillStyle = '#fde047';
    ctx.fill();
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 1.2, r * 0.16, r * 0.2), accent, ink, 0.7);
  } else if (form === 'snowqueen') {
    // Icy gown.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.34, -r * 0.04], [r * 0.34, -r * 0.04], [r * 0.78, r * 0.94], [-r * 0.78, r * 0.94]]), main, ink);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * r * 0.18, r * 0.18);
      ctx.lineTo(i * r * 0.34, r * 0.9);
      stroke(ctx, r, ink, 0.55);
    }
    // Cape collar.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.48, -r * 0.04], [0, -r * 0.32], [r * 0.48, -r * 0.04], [r * 0.24, r * 0.14], [0, -r * 0.02], [-r * 0.24, r * 0.14]]), accent, ink, 0.75);
    // Head + hair.
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.42, r * 0.38), '#e0f2fe', ink);
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.7, r * 0.44, r * 0.22, 0), light, ink, 0.7);
    // Tiara.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.34, -r * 0.72], [-r * 0.42, -r * 1.08], [-r * 0.12, -r * 0.9], [0, -r * 1.18], [r * 0.12, -r * 0.9], [r * 0.42, -r * 1.08], [r * 0.34, -r * 0.72]]), '#e9d5ff', ink, 0.7);
    eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.42, r * 0.065, ink, { blink });
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.26, r * 0.045), accent, ink, 0.35);
    smile(ctx, r, 0, -r * 0.22, r * 0.09, ink);
    // Snowflake in hand.
    snowDot(r * 0.66, r * 0.14, r * 0.12, light);
    ctx.save();
    ctx.translate(r * 0.66, r * 0.14);
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1, r * 0.05);
    for (let i = 0; i < 3; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(-r * 0.17, 0);
      ctx.lineTo(r * 0.17, 0);
      ctx.stroke();
    }
    ctx.restore();
  } else if (form === 'yeti') {
    // Big furry body.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.32, r * 0.72, r * 0.7), light, ink);
    // Fur tufts.
    for (let i = 0; i < 7; i++) {
      const a = -0.9 + i * 0.3;
      fillShape(ctx, r, (c) => poly(c, [[Math.cos(a) * r * 0.64, r * 0.32 + Math.sin(a) * r * 0.62], [Math.cos(a) * r * 0.84, r * 0.32 + Math.sin(a) * r * 0.86], [Math.cos(a + 0.12) * r * 0.66, r * 0.32 + Math.sin(a + 0.12) * r * 0.62]]), light, ink, 0.7);
    }
    // Arms.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.72, r * 0.26 + sway * r, r * 0.22, r * 0.42, 0.35), light, ink);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.72, r * 0.26 - sway * r, r * 0.22, r * 0.42, -0.35), light, ink);
    // Face.
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.28, r * 0.44, r * 0.38), '#bfdbfe', ink);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.38, r * 0.08, ink, { blink });
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.16, r * 0.13, r * 0.09), ink, ink, 0.45);
    // Teeth.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.16, -r * 0.08, r * 0.32, r * 0.12, r * 0.04), WHITE, ink, 0.55);
    for (const x of [-0.08, 0, 0.08]) {
      ctx.beginPath();
      ctx.moveTo(x * r, -r * 0.08);
      ctx.lineTo(x * r, r * 0.04);
      stroke(ctx, r, ink, 0.35);
    }
    // Little horns.
    for (const side of [-1, 1]) fillShape(ctx, r, (c) => poly(c, [[side * r * 0.34, -r * 0.6], [side * r * 0.52, -r * 0.94], [side * r * 0.18, -r * 0.66]]), light, ink, 0.75);
  } else if (form === 'frostking') {
    // Robe.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.44, -r * 0.04], [r * 0.44, -r * 0.04], [r * 0.8, r * 0.96], [-r * 0.8, r * 0.96]]), main, ink);
    // White beard.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.36, -r * 0.2], [r * 0.36, -r * 0.2], [r * 0.22, r * 0.48], [0, r * 0.66], [-r * 0.22, r * 0.48]]), WHITE, ink);
    // Face.
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.38, r * 0.32), '#dbeafe', ink);
    eyes(ctx, r, -r * 0.12, r * 0.12, -r * 0.4, r * 0.06, ink, { blink });
    // Ice crown.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.38, -r * 0.64], [-r * 0.48, -r * 1.08], [-r * 0.18, -r * 0.86], [0, -r * 1.22], [r * 0.18, -r * 0.86], [r * 0.48, -r * 1.08], [r * 0.38, -r * 0.64]]), accent, ink);
    // Staff.
    ctx.beginPath();
    ctx.moveTo(r * 0.72, -r * 0.5);
    ctx.lineTo(r * 0.72, r * 1.0);
    stroke(ctx, r, ink, 1.6);
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.stroke();
    ctx.save();
    ctx.translate(r * 0.72, -r * 0.66);
    ctx.strokeStyle = light;
    ctx.lineWidth = Math.max(1, r * 0.06);
    for (let i = 0; i < 3; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(-r * 0.22, 0);
      ctx.lineTo(r * 0.22, 0);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // santa (secret).
    // Sack behind.
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.34, -r * 0.1);
      c.quadraticCurveTo(r * 1.02, -r * 0.26, r * 1.02, r * 0.34);
      c.quadraticCurveTo(r * 1.0, r * 0.86, r * 0.46, r * 0.72);
      c.quadraticCurveTo(r * 0.28, r * 0.38, r * 0.34, -r * 0.1);
      c.closePath();
    }, accent, ink);
    // Boots.
    for (const side of [-1, 1]) {
      fillShape(ctx, r, (c) => rrect(c, side * r * 0.24 - r * 0.14, r * 0.68, r * 0.28, r * 0.3, r * 0.08), ink, ink, 0.5);
      fillShape(ctx, r, (c) => ellipse(c, side * r * 0.3, r * 0.94, r * 0.22, r * 0.11), ink, ink, 0.55);
      ctx.beginPath();
      rrect(ctx, side * r * 0.24 - r * 0.16, r * 0.66, r * 0.32, r * 0.1, r * 0.04);
      ctx.fillStyle = WHITE;
      ctx.fill();
    }
    // Suit.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.48, -r * 0.04);
      c.quadraticCurveTo(-r * 0.66, r * 0.3, -r * 0.56, r * 0.72);
      c.lineTo(r * 0.56, r * 0.72);
      c.quadraticCurveTo(r * 0.66, r * 0.3, r * 0.48, -r * 0.04);
      c.closePath();
    }, main, ink);
    // White trim and belt.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.6, r * 0.18, r * 1.2, r * 0.18, r * 0.08), WHITE, ink, 0.65);
    ctx.beginPath();
    rrect(ctx, -r * 0.58, r * 0.5, r * 1.16, r * 0.2, r * 0.06);
    ctx.fillStyle = ink;
    ctx.fill();
    fillShape(ctx, r, (c) => rrect(c, -r * 0.13, r * 0.46, r * 0.26, r * 0.28, r * 0.05), '#fde047', ink, 0.55);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.66, r * 1.0, r * 0.12, r * 0.06), WHITE, ink, 0.55);
    // Waving arm.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.68, r * 0.08 + sway * r * 1.4, r * 0.2, r * 0.4, 0.7), main, ink);
    fillShape(ctx, r, (c) => circle(c, -r * 0.86, -r * 0.12 + sway * r * 1.4, r * 0.15), WHITE, ink, 0.8);
    // Head.
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.34, r * 0.4), '#ffd7b5', ink);
    // Big white beard.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.38, -r * 0.28);
      c.quadraticCurveTo(-r * 0.52, r * 0.18, 0, r * 0.44);
      c.quadraticCurveTo(r * 0.52, r * 0.18, r * 0.38, -r * 0.28);
      c.quadraticCurveTo(r * 0.2, -r * 0.08, 0, -r * 0.12);
      c.quadraticCurveTo(-r * 0.2, -r * 0.08, -r * 0.38, -r * 0.28);
      c.closePath();
    }, WHITE, ink);
    // Moustache.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.13, -r * 0.18, r * 0.18, r * 0.09, 0.18), WHITE, ink, 0.6);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.13, -r * 0.18, r * 0.18, r * 0.09, -0.18), WHITE, ink, 0.6);
    // Face details.
    eyes(ctx, r, -r * 0.14, r * 0.14, -r * 0.36, r * 0.065, ink, { blink });
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.26, r * 0.09, r * 0.07), accent, ink, 0.45);
    fillShape(ctx, r, (c) => circle(c, -r * 0.28, -r * 0.24, r * 0.065), rgba('#fb7185', 0.75), rgba('#fb7185', 0.3), 0.3);
    fillShape(ctx, r, (c) => circle(c, r * 0.28, -r * 0.24, r * 0.065), rgba('#fb7185', 0.75), rgba('#fb7185', 0.3), 0.3);
    // Hat.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.44, -r * 0.56);
      c.quadraticCurveTo(-r * 0.32, -r * 1.18, r * 0.18, -r * 1.12);
      c.quadraticCurveTo(r * 0.52, -r * 1.08, r * 0.58, -r * 0.82);
      c.quadraticCurveTo(r * 0.26, -r * 0.86, r * 0.44, -r * 0.56);
      c.closePath();
    }, main, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.66, r * 1.0, r * 0.2, r * 0.1), WHITE, ink, 0.75);
    fillShape(ctx, r, (c) => circle(c, r * 0.68, -r * 0.86, r * 0.15), WHITE, ink, 0.85);
    // Gift peeking out of the sack.
    fillShape(ctx, r, (c) => rrect(c, r * 0.72, r * 0.16, r * 0.34, r * 0.32, r * 0.05), '#22c55e', ink, 0.65);
    ctx.beginPath();
    ctx.moveTo(r * 0.89, r * 0.16);
    ctx.lineTo(r * 0.89, r * 0.48);
    ctx.moveTo(r * 0.72, r * 0.32);
    ctx.lineTo(r * 1.06, r * 0.32);
    stroke(ctx, r, '#fde047', 1.1);
  }
}

/* ------------------------------------------------------------------ */
/* Public entry                                                        */
/* ------------------------------------------------------------------ */

export function drawCharacterArt(
  ctx: CanvasRenderingContext2D,
  spec: CharacterSpec,
  time: number,
  radius: number,
  options: CharacterArtOptions = {},
): void {
  const r = Math.max(4, radius);
  const reduced = options.reducedMotion === true;
  const t = reduced ? 0 : time;
  const phase = hashPhase(`${spec.category}:${spec.form}`);
  const p = spec.palette;

  ctx.save();
  if (options.tilt) ctx.rotate(Math.max(-0.14, Math.min(0.14, options.tilt * 0.22)));
  if (options.pulse) {
    const k = 1 + options.pulse * 0.16;
    ctx.scale(k, k);
  }

  const wave3 = spec.category === 'ocean' || spec.category === 'dinosaur';
  const wave4 = spec.category === 'pickleball' || isWave4Category(spec.category);
  const wave5 = isWave5Category(spec.category);
  const wave6 = isWave6Category(spec.category);
  if (!wave3 && !wave4 && !wave5 && !wave6) {
    drawAura(ctx, spec, r, t, reduced);
    drawParticles(ctx, spec, r, t, reduced, phase);
  }

  // Subtle whole-character idle bob and sway, frozen for Reduce Motion.
  const bob = reduced ? 0 : Math.sin(t * 2 + phase) * r * 0.035;
  ctx.save();
  ctx.translate(0, bob);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (spec.category === 'spaceship') drawShip(ctx, spec.form, p, r, t, reduced);
  else if (spec.category === 'animal') drawAnimal(ctx, spec.form, p, r, t, reduced);
  else if (spec.category === 'alien') drawAlien(ctx, spec.form, p, r, t, reduced);
  else if (spec.category === 'car') drawCar(ctx, spec.form, p, r, t, reduced);
  else if (spec.category === 'christmas') drawChristmas(ctx, spec.form, p, r, t, reduced);
  else if (wave3) {
    drawWave3Character(ctx, spec.category, spec.form, p, spec.ink ?? p[3] ?? INK, r, t, reduced, phase, {
      runTime: options.runTime,
    });
  } else if (isWave4Category(spec.category) || spec.category === 'pickleball') {
    drawWave4Character(ctx, spec.category, spec.form, p, spec.ink ?? p[4] ?? p[3] ?? INK, r, t, reduced, phase, {
      runTime: options.runTime,
    });
  } else if (wave5) {
    drawWave5Character(ctx, spec.category, spec.form, p, spec.ink ?? p[3] ?? INK, r, t, reduced, phase, {
      runTime: options.runTime,
    });
  } else if (wave6) {
    drawWave6Character(ctx, spec.category, spec.form, p, spec.ink ?? p[3] ?? INK, r, t, reduced, phase, {
      runTime: options.runTime,
    });
  } else drawWave2Character(ctx, spec.category, spec.form, p, spec.ink ?? p[3] ?? INK, r, t, reduced, phase);
  ctx.restore();

  // Extra secret sparkle glint in front (static under Reduce Motion).
  if (spec.tier === 'secret') {
    const glint = reduced ? 0.4 : (t * 0.5) % 1;
    const gx = wave5 || wave6 ? r * 0.5 : wave3 ? r * 0.46 : r * 0.58;
    const gy = wave5 || wave6 ? -r * 0.7 : wave3 ? -r * 0.66 : -r * 0.78;
    const gs = wave5 || wave6 ? r * 0.1 : wave3 ? r * 0.1 : r * 0.14;
    const glintAlpha = wave5 ? 0.2 : wave6 ? 0.2 : 0.7 + 0.3 * Math.sin(glint * Math.PI);
    sparkle(ctx, gx, gy, gs, rgba('#ffffff', glintAlpha));
  }
  ctx.restore();
}
