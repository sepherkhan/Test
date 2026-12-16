/**
 * CRATE WAVE 2 code-drawn character art (SPORTS, FOOD, MUSIC, FANTASY, ROBOT).
 *
 * Every form is layered Canvas 2D with one bold silhouette, a 2-3 px ink
 * outline, two dot eyes and flat crate colours so it reads at 48 px. Motion is
 * calm and frozen automatically when `t` is 0 (Reduce Motion).
 */

type PathFn = (ctx: CanvasRenderingContext2D) => void;
type Palette = readonly string[];

const WHITE = '#ffffff';

function stroke(ctx: CanvasRenderingContext2D, r: number, color: string, width = 1): void {
  ctx.lineWidth = Math.max(1.4, r * 0.125 * width);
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
  ctx.arc(x, y, Math.max(0.01, rad), 0, Math.PI * 2);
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

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.beginPath();
  star(ctx, 0, 0, size, size * 0.34, 4);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function eyes(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  size: number,
  color: string,
  blink = false,
  shine = WHITE,
): void {
  for (const x of [x1, x2]) {
    if (blink) {
      ctx.beginPath();
      rrect(ctx, x - size * 0.85, y - size * 0.18, size * 1.7, size * 0.36, size * 0.18);
      ctx.fillStyle = color;
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, size, size * 1.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - size * 0.28, y - size * 0.34, Math.max(0.8, size * 0.3), 0, Math.PI * 2);
    ctx.fillStyle = shine;
    ctx.fill();
  }
}

function smile(ctx: CanvasRenderingContext2D, r: number, x: number, y: number, w: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.quadraticCurveTo(x, y + w * 0.72, x + w, y);
  stroke(ctx, r, color, 1);
}

/* ------------------------------------------------------------------ */
/* SPORTS                                                              */
/* ------------------------------------------------------------------ */

function drawSports(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const extra = p[3] ?? accent;

  if (form === 'kick') {
    const spin = reduced ? 0 : Math.sin(t * 1.2 + phase) * 0.08;
    ctx.save();
    ctx.rotate(spin);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.68, r * 0.34, r * 0.26, r * 0.12), accent, ink);
    fillShape(ctx, r, (c) => rrect(c, r * 0.16, r * 0.68, r * 0.34, r * 0.26, r * 0.12), accent, ink);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.05, r * 0.78), light, ink);
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.36], [r * 0.24, -r * 0.18], [r * 0.15, r * 0.1], [-r * 0.15, r * 0.1], [-r * 0.24, -r * 0.18]]), main, ink, 0.5);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.56, r * 0.22], [-r * 0.34, r * 0.3], [-r * 0.4, r * 0.5]]), main, ink, 0.45);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.56, r * 0.22], [r * 0.34, r * 0.3], [r * 0.4, r * 0.5]]), main, ink, 0.45);
    eyes(ctx, -r * 0.2, r * 0.2, -r * 0.08, r * 0.085, ink);
    ctx.restore();
    return;
  }

  if (form === 'hoop') {
    const bounce = reduced ? 0 : Math.sin(t * 2.2 + phase) * r * 0.04;
    fillShape(ctx, r, (c) => circle(c, 0, bounce, r * 0.84), light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.7, r * 0.2 + bounce);
      c.quadraticCurveTo(0, r * 0.48 + bounce, r * 0.7, r * 0.2 + bounce);
      c.lineTo(r * 0.58, r * 0.55 + bounce);
      c.quadraticCurveTo(0, r * 0.82 + bounce, -r * 0.58, r * 0.55 + bounce);
      c.closePath();
    }, accent, ink, 0.8);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.38, r * 0.36 + bounce);
      c.lineTo(-r * 0.28, r * 0.64 + bounce);
      c.moveTo(0, r * 0.44 + bounce);
      c.lineTo(0, r * 0.76 + bounce);
      c.moveTo(r * 0.38, r * 0.36 + bounce);
      c.lineTo(r * 0.28, r * 0.64 + bounce);
    }, ink, 0.55);
    eyes(ctx, -r * 0.24, r * 0.24, -r * 0.14 + bounce, r * 0.095, main);
    smile(ctx, r, 0, r * 0.02 + bounce, r * 0.2, main);
    return;
  }

  if (form === 'ace') {
    const glint = reduced ? 0.4 : (t * 0.25 + phase) % 1;
    // Bat behind.
    ctx.save();
    ctx.translate(r * 0.62, -r * 0.1);
    ctx.rotate(0.45);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.13, -r * 0.92, r * 0.26, r * 0.95, r * 0.12), p[2], ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.13, r * 0.02, r * 0.26, r * 0.34, r * 0.1), p[2], ink);
    ctx.restore();
    fillShape(ctx, r, (c) => circle(c, -r * 0.12, r * 0.05, r * 0.74), light, ink, 1.1);
    line(ctx, r, (c) => {
      c.arc(r * 0.18, -r * 0.02, r * 0.6, -0.85, 0.65);
    }, p[1], 1.1);
    for (let i = 0; i < 3; i++) {
      const a = -0.5 + i * 0.42;
      const sx = r * 0.18 + Math.cos(a) * r * 0.6;
      const sy = -r * 0.02 + Math.sin(a) * r * 0.6;
      fillShape(ctx, r, (c) => circle(c, sx, sy, r * 0.045), p[1], ink, 0.3);
    }
    eyes(ctx, -r * 0.34, r * 0.02, -r * 0.04, r * 0.085, ink);
    smile(ctx, r, -r * 0.16, r * 0.2, r * 0.17, ink);
    if (!reduced) sparkle(ctx, r * 0.36, -r * 0.42, r * 0.1, extra, 0.55 + 0.35 * Math.sin(glint * Math.PI * 2));
    return;
  }

  if (form === 'rally') {
    const sway = reduced ? 0 : Math.sin(t * 1.5 + phase) * 0.08;
    ctx.save();
    ctx.rotate(sway);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.13, r * 0.26, r * 0.26, r * 0.7, r * 0.12), main, ink);
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.26, r * 0.66, r * 0.76), light, ink, 1.1);
    line(ctx, r, (c) => {
      for (let i = -2; i <= 2; i++) {
        c.moveTo(i * r * 0.2, -r * 0.86);
        c.lineTo(i * r * 0.2, r * 0.34);
        c.moveTo(-r * 0.52, -r * 0.26 + i * r * 0.2);
        c.lineTo(r * 0.52, -r * 0.26 + i * r * 0.2);
      }
    }, accent, 0.42);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.26, r * 0.5), light, ink, 0.6);
    eyes(ctx, -r * 0.2, r * 0.2, -r * 0.32, r * 0.09, ink);
    smile(ctx, r, 0, -r * 0.1, r * 0.18, ink);
    ctx.restore();
    return;
  }

  if (form === 'boxer') {
    const bump = reduced ? 0 : Math.abs(Math.sin(t * Math.PI + phase)) * r * 0.05;
    fillShape(ctx, r, (c) => circle(c, -r * 0.42 - bump, r * 0.12, r * 0.4), light, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, r * 0.42 + bump, -r * 0.02, r * 0.4), light, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.55 - bump, r * 0.34, r * 0.26, r * 0.25, r * 0.08), main, ink);
    fillShape(ctx, r, (c) => rrect(c, r * 0.29 + bump, r * 0.2, r * 0.26, r * 0.25, r * 0.08), main, ink);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.55 - bump, -r * 0.16, r * 0.18, r * 0.18, r * 0.07), extra, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, r * 0.37 + bump, -r * 0.3, r * 0.18, r * 0.18, r * 0.07), extra, ink, 0.6);
    eyes(ctx, -r * 0.58 - bump, -r * 0.26 - bump, r * 0.1, r * 0.075, ink);
    smile(ctx, r, -r * 0.42 - bump, r * 0.24, r * 0.12, ink);
    eyes(ctx, r * 0.26 + bump, r * 0.58 + bump, -r * 0.05, r * 0.075, ink);
    smile(ctx, r, r * 0.42 + bump, r * 0.09, r * 0.12, ink);
    return;
  }

  if (form === 'blade') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.78, r * 0.56);
      c.quadraticCurveTo(-r * 0.95, r * 0.86, -r * 0.58, r * 0.86);
      c.lineTo(r * 0.72, r * 0.86);
      c.quadraticCurveTo(r * 0.9, r * 0.84, r * 0.78, r * 0.62);
      c.closePath();
    }, accent, ink);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.62, r * 0.42);
      c.quadraticCurveTo(-r * 0.66, -r * 0.9, 0, -r * 0.94);
      c.quadraticCurveTo(r * 0.66, -r * 0.9, r * 0.62, r * 0.42);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.08, r * 1.12, r * 0.32, r * 0.14), main, ink, 0.75);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.18, -r * 0.76, r * 0.36, r * 0.34, r * 0.12), extra, ink, 0.6);
    eyes(ctx, -r * 0.22, r * 0.22, r * 0.08, r * 0.085, WHITE);
    if (!reduced) line(ctx, r, (c) => {
      c.moveTo(-r * 0.5, r * 0.98);
      c.quadraticCurveTo(-r * 0.2, r * 1.05, r * 0.1, r * 0.98);
    }, accent, 0.6);
    return;
  }

  if (form === 'drift') {
    const sweep = reduced ? 0.2 : (t * 0.4 + phase) % 1;
    fillShape(ctx, r, (c) => circle(c, r * 0.42, r * 0.68, r * 0.3), main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, r * 0.42, r * 0.68, r * 0.11), extra, ink, 0.5);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.7, r * 0.48);
      c.quadraticCurveTo(-r * 0.78, -r * 0.86, 0, -r * 0.9);
      c.quadraticCurveTo(r * 0.78, -r * 0.86, r * 0.68, r * 0.48);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.56, -r * 0.02);
      c.quadraticCurveTo(0, -r * 0.34, r * 0.58, -r * 0.04);
      c.lineTo(r * 0.52, r * 0.24);
      c.quadraticCurveTo(0, r * 0.04, -r * 0.52, r * 0.26);
      c.closePath();
    }, main, ink, 0.9);
    const glint = -r * 0.4 + sweep * r * 0.8;
    fillShape(ctx, r, (c) => rrect(c, glint - r * 0.07, -r * 0.11, r * 0.14, r * 0.2, r * 0.05), accent, ink, 0.35);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.3, -r * 0.68, r * 0.6, r * 0.18, r * 0.08), accent, ink, 0.6);
    return;
  }

  if (form === 'wave') {
    const shimmer = reduced ? 0 : Math.sin(t * 1.7 + phase) * r * 0.04;
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.88, r * 0.24);
      c.quadraticCurveTo(-r * 0.9, -r * 0.32, -r * 0.2, -r * 0.36);
      c.quadraticCurveTo(r * 0.56, -r * 0.42, r * 0.88, r * 0.16);
      c.quadraticCurveTo(r * 0.5, r * 0.08, r * 0.22, r * 0.3);
      c.quadraticCurveTo(-r * 0.3, r * 0.58, -r * 0.88, r * 0.24);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.4, -r * 0.2);
      c.quadraticCurveTo(-r * 0.08, -r * 0.85, r * 0.5, -r * 0.58 + shimmer);
      c.quadraticCurveTo(r * 0.16, -r * 0.46, r * 0.1, -r * 0.12);
      c.closePath();
    }, main, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, r * 0.36, -r * 0.54 + shimmer, r * 0.15), accent, ink, 0.55);
    eyes(ctx, -r * 0.28, r * 0.1, r * 0.12, r * 0.08, ink);
    smile(ctx, r, -r * 0.09, r * 0.3, r * 0.16, ink);
    line(ctx, r, (c) => {
      c.moveTo(r * 0.5, -r * 0.44 + shimmer);
      c.quadraticCurveTo(r * 0.86, -r * 0.5 + shimmer, r * 0.78, -r * 0.86 + shimmer);
    }, accent, 0.7);
    return;
  }

  if (form === 'general') {
    const glint = reduced ? 0.4 : (t * 0.3 + phase) % 1;
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.68, r * 0.5);
      c.quadraticCurveTo(-r * 0.72, -r * 0.82, 0, -r * 0.88);
      c.quadraticCurveTo(r * 0.72, -r * 0.82, r * 0.68, r * 0.5);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.6, -r * 0.02, r * 1.2, r * 0.24, r * 0.1), p[2], ink, 0.75);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.14, -r * 0.8, r * 0.28, r * 0.5, r * 0.08), p[1], ink, 0.65);
    ctx.save();
    ctx.beginPath();
    star(ctx, 0, -r * 0.44, r * 0.2, r * 0.085, 5);
    ctx.fillStyle = p[3];
    ctx.fill();
    stroke(ctx, r, ink, 0.5);
    ctx.restore();
    eyes(ctx, -r * 0.26, r * 0.26, r * 0.16, r * 0.09, ink);
    line(ctx, r, (c) => {
      c.moveTo(r * 0.42, r * 0.2);
      c.quadraticCurveTo(r * 0.92, -r * 0.06, r * 0.68, -r * 0.68);
    }, light, 0.75);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.68, -r * 0.68, r * 0.12, r * 0.07, 0.5), light, ink, 0.55);
    if (!reduced) sparkle(ctx, -r * 0.38, -r * 0.56, r * 0.09, p[3], 0.45 + 0.3 * Math.sin(glint * Math.PI * 2));
    return;
  }

  // Golden Champ (secret): gold medal body with ribbon, crown and calm rays.
  {
    const pulse = reduced ? 0 : Math.sin(t * 1.3 + phase);
    ctx.save();
    ctx.globalAlpha = 0.16 + (reduced ? 0 : 0.05 * pulse);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (reduced ? 0 : t * 0.25);
      line(ctx, r, (c) => {
        c.moveTo(Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05);
        c.lineTo(Math.cos(a) * r * 1.52, Math.sin(a) * r * 1.52);
      }, p[0], 1.4);
    }
    ctx.restore();
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.48, -r * 0.86], [-r * 0.12, -r * 0.6], [-r * 0.34, -r * 0.24]]), p[2], ink);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.48, -r * 0.86], [r * 0.12, -r * 0.6], [r * 0.34, -r * 0.24]]), p[2], ink);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.12, r * 0.76), p[0], ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.12, r * 0.56), p[1], ink, 0.6);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.52, -r * 0.68);
      c.lineTo(-r * 0.38, -r * 1.04);
      c.lineTo(-r * 0.16, -r * 0.82);
      c.lineTo(0, -r * 1.14);
      c.lineTo(r * 0.16, -r * 0.82);
      c.lineTo(r * 0.38, -r * 1.04);
      c.lineTo(r * 0.52, -r * 0.68);
      c.closePath();
    }, p[2], ink);
    eyes(ctx, -r * 0.24, r * 0.24, r * 0.08, r * 0.095, p[3]);
    smile(ctx, r, 0, r * 0.3, r * 0.22, p[3]);
    // Two calm orbiters.
    const oa = reduced ? 0.5 : t * 0.8;
    for (let i = 0; i < 2; i++) {
      const a = oa + i * Math.PI;
      fillShape(ctx, r, (c) => circle(c, Math.cos(a) * r * 1.02, Math.sin(a) * r * 0.72 + r * 0.12, r * 0.1), p[2], ink, 0.5);
    }
    return;
  }
}

/* ------------------------------------------------------------------ */
/* FOOD                                                                */
/* ------------------------------------------------------------------ */

function drawFood(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const extra = p[3] ?? accent;

  if (form === 'burger') {
    const bob = reduced ? 0 : Math.sin(t * 1.6 + phase) * r * 0.035;
    const blink = !reduced && ((t + phase) % 4) > 3.86;
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.78, -r * 0.02 + bob);
      c.quadraticCurveTo(-r * 0.72, -r * 0.64 + bob, 0, -r * 0.66 + bob);
      c.quadraticCurveTo(r * 0.72, -r * 0.64 + bob, r * 0.78, -r * 0.02 + bob);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.82, r * 0.12 + bob);
      c.quadraticCurveTo(-r * 0.5, -r * 0.08 + bob, -r * 0.2, r * 0.1 + bob);
      c.quadraticCurveTo(r * 0.1, r * 0.26 + bob, r * 0.36, r * 0.06 + bob);
      c.quadraticCurveTo(r * 0.6, -r * 0.04 + bob, r * 0.82, r * 0.14 + bob);
      c.lineTo(r * 0.78, r * 0.34 + bob);
      c.lineTo(-r * 0.78, r * 0.34 + bob);
      c.closePath();
    }, accent, ink, 0.85);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.76, r * 0.3 + bob, r * 1.52, r * 0.28, r * 0.1), main, ink);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.56, r * 0.3 + bob], [-r * 0.34, r * 0.3 + bob], [-r * 0.48, r * 0.64 + bob]]), extra, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.7, r * 0.56 + bob, r * 1.4, r * 0.24, r * 0.12), light, ink);
    eyes(ctx, -r * 0.24, r * 0.24, -r * 0.22 + bob, r * 0.085, ink, blink);
    smile(ctx, r, 0, -r * 0.04 + bob, r * 0.2, ink);
    return;
  }

  if (form === 'donut') {
    const rock = reduced ? 0 : Math.sin(t * 1.4 + phase) * 0.06;
    ctx.save();
    ctx.rotate(rock);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.86), main, ink, 1.15);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.58, r * 0.06);
      c.quadraticCurveTo(-r * 0.7, -r * 0.7, 0, -r * 0.76);
      c.quadraticCurveTo(r * 0.7, -r * 0.7, r * 0.6, r * 0.1);
      c.quadraticCurveTo(r * 0.34, r * 0.34, r * 0.18, r * 0.08);
      c.quadraticCurveTo(0, -r * 0.18, -r * 0.18, r * 0.12);
      c.quadraticCurveTo(-r * 0.42, r * 0.34, -r * 0.58, r * 0.06);
      c.closePath();
    }, extra ? light : light, ink, 0.7);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.3), ink, ink, 0.7);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.23), '#2A1712', ink, 0.3);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.38, -r * 0.42);
      c.lineTo(-r * 0.28, -r * 0.5);
      c.moveTo(r * 0.26, -r * 0.46);
      c.lineTo(r * 0.36, -r * 0.38);
      c.moveTo(r * 0.44, r * 0.08);
      c.lineTo(r * 0.48, r * 0.22);
    }, accent, 1.2);
    eyes(ctx, -r * 0.2, r * 0.2, -r * 0.1, r * 0.075, ink);
    smile(ctx, r, 0, r * 0.08, r * 0.16, ink);
    ctx.restore();
    return;
  }

  if (form === 'sushi') {
    const sway = reduced ? 0 : Math.sin(t * 1.5 + phase) * r * 0.03;
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.32, r * 0.84, r * 0.38), light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.82, r * 0.08 + sway);
      c.quadraticCurveTo(-r * 0.3, -r * 0.44 + sway, r * 0.3, -r * 0.4 + sway);
      c.quadraticCurveTo(r * 0.72, -r * 0.34 + sway, r * 0.82, r * 0.08 + sway);
      c.quadraticCurveTo(0, r * 0.28 + sway, -r * 0.82, r * 0.08 + sway);
      c.closePath();
    }, accent, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.62, -r * 0.14 + sway);
      c.quadraticCurveTo(-r * 0.2, -r * 0.3 + sway, r * 0.3, -r * 0.24 + sway);
    }, light, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.22, -r * 0.28, r * 0.44, r * 0.82, r * 0.07), main, ink, 0.85);
    eyes(ctx, -r * 0.3, r * 0.3, r * 0.38, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.52, r * 0.16, ink);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.48, r * 0.12, r * 0.1, r * 0.06, -0.5), extra, ink, 0.5);
    return;
  }

  if (form === 'pizza') {
    const tilt = reduced ? 0 : Math.sin(t * 1.3 + phase) * 0.06;
    ctx.save();
    ctx.rotate(tilt);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.9);
      c.lineTo(r * 0.78, r * 0.68);
      c.quadraticCurveTo(0, r * 0.94, -r * 0.78, r * 0.68);
      c.closePath();
    }, main, ink, 1.1);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.72, r * 0.62);
      c.quadraticCurveTo(0, r * 0.88, r * 0.72, r * 0.62);
    }, light, 1.6);
    fillShape(ctx, r, (c) => circle(c, -r * 0.26, -r * 0.12, r * 0.15), accent, ink, 0.7);
    fillShape(ctx, r, (c) => circle(c, r * 0.26, r * 0.12, r * 0.15), accent, ink, 0.7);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.68, r * 0.14), extra, ink, 0.6);
    eyes(ctx, -r * 0.17, r * 0.17, r * 0.26, r * 0.075, ink);
    smile(ctx, r, 0, r * 0.4, r * 0.14, ink);
    ctx.restore();
    return;
  }

  if (form === 'taco') {
    const rock = reduced ? 0 : Math.sin(t * 1.4 + phase) * 0.05;
    ctx.save();
    ctx.rotate(rock);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.82, -r * 0.34);
      c.quadraticCurveTo(-r * 0.9, r * 0.82, 0, r * 0.86);
      c.quadraticCurveTo(r * 0.9, r * 0.82, r * 0.82, -r * 0.34);
      c.quadraticCurveTo(r * 0.46, -r * 0.06, r * 0.16, -r * 0.18);
      c.quadraticCurveTo(-r * 0.26, 0, -r * 0.5, -r * 0.22);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.68, -r * 0.28);
      c.quadraticCurveTo(-r * 0.2, -r * 0.54, r * 0.28, -r * 0.34);
      c.quadraticCurveTo(r * 0.58, -r * 0.18, r * 0.72, -r * 0.3);
      c.lineTo(r * 0.62, r * 0.06);
      c.quadraticCurveTo(0, -r * 0.12, -r * 0.62, r * 0.08);
      c.closePath();
    }, main, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, r * 0.18, -r * 0.22, r * 0.09), accent, ink, 0.5);
    fillShape(ctx, r, (c) => circle(c, -r * 0.34, -r * 0.24, r * 0.08), extra, ink, 0.5);
    eyes(ctx, -r * 0.22, r * 0.22, r * 0.34, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.5, r * 0.18, ink);
    ctx.restore();
    return;
  }

  if (form === 'icecream') {
    const drip = reduced ? 0 : (Math.sin(t * 1.2 + phase) + 1) * 0.5;
    const blink = !reduced && ((t + phase) % 4) > 3.86;
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.46, r * 0.12], [r * 0.46, r * 0.12], [0, r * 0.98]]), light, ink, 1.1);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.22, r * 0.32);
      c.lineTo(r * 0.16, r * 0.52);
      c.moveTo(r * 0.2, r * 0.26);
      c.lineTo(-r * 0.12, r * 0.66);
    }, p[3], 0.55);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.28, r * 0.48), main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.68, r * 0.36), extra, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.08, -r * 0.12, r * 0.16, r * 0.18 + drip * r * 0.16, r * 0.08), main, ink, 0.55);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 1.04, r * 0.13), p[3], ink, 0.7);
    eyes(ctx, -r * 0.13, r * 0.13, -r * 0.72, r * 0.065, ink, blink);
    smile(ctx, r, 0, -r * 0.56, r * 0.12, ink);
    return;
  }

  if (form === 'watermelon') {
    const bob = reduced ? 0 : Math.sin(t * 1.4 + phase) * r * 0.03;
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.9, r * 0.05 + bob);
      c.quadraticCurveTo(0, -r * 0.2 + bob, r * 0.9, r * 0.05 + bob);
      c.quadraticCurveTo(r * 0.78, r * 0.86 + bob, 0, r * 0.86 + bob);
      c.quadraticCurveTo(-r * 0.78, r * 0.86 + bob, -r * 0.9, r * 0.05 + bob);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.75, r * 0.08 + bob);
      c.quadraticCurveTo(0, -r * 0.1 + bob, r * 0.75, r * 0.08 + bob);
      c.quadraticCurveTo(r * 0.64, r * 0.70 + bob, 0, r * 0.70 + bob);
      c.quadraticCurveTo(-r * 0.64, r * 0.70 + bob, -r * 0.75, r * 0.08 + bob);
      c.closePath();
    }, main, ink, 0.8);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.58, r * 0.14 + bob);
      c.quadraticCurveTo(0, r * 0.0 + bob, r * 0.58, r * 0.14 + bob);
      c.quadraticCurveTo(r * 0.46, r * 0.54 + bob, 0, r * 0.54 + bob);
      c.quadraticCurveTo(-r * 0.46, r * 0.54 + bob, -r * 0.58, r * 0.14 + bob);
      c.closePath();
    }, accent, ink, 0.7);
    for (const [sx, sy] of [[-0.28, 0.28], [0.28, 0.28], [0, 0.4]] as const) {
      fillShape(ctx, r, (c) => ellipse(c, sx * r, sy * r + bob, r * 0.045, r * 0.07, sx * 0.5), ink, ink, 0.3);
    }
    eyes(ctx, -r * 0.18, r * 0.18, r * 0.2 + bob, r * 0.065, ink);
    smile(ctx, r, 0, r * 0.32 + bob, r * 0.14, ink);
    return;
  }

  if (form === 'hotdog') {
    const glide = reduced ? 0 : Math.sin(t * 1.1 + phase) * r * 0.05;
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.9, -r * 0.04 + glide);
      c.quadraticCurveTo(-r * 0.86, -r * 0.52 + glide, -r * 0.36, -r * 0.46 + glide);
      c.lineTo(r * 0.78, -r * 0.34 + glide);
      c.quadraticCurveTo(r * 0.96, -r * 0.24 + glide, r * 0.9, r * 0.12 + glide);
      c.lineTo(-r * 0.84, r * 0.12 + glide);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.86, r * 0.04 + glide, r * 1.76, r * 0.44, r * 0.2), light, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.78, -r * 0.22 + glide, r * 1.58, r * 0.42, r * 0.2), accent, ink, 1.1);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.56, -r * 0.02 + glide);
      c.lineTo(-r * 0.34, -r * 0.17 + glide);
      c.lineTo(-r * 0.12, -r * 0.02 + glide);
      c.lineTo(r * 0.1, -r * 0.17 + glide);
      c.lineTo(r * 0.32, -r * 0.02 + glide);
      c.lineTo(r * 0.56, -r * 0.15 + glide);
    }, extra, 1.2);
    eyes(ctx, -r * 0.28, r * 0.12, -r * 0.06 + glide, r * 0.075, ink);
    smile(ctx, r, -r * 0.08, r * 0.06 + glide, r * 0.15, ink);
    return;
  }

  if (form === 'candy') {
    const flutter = reduced ? 0 : Math.sin(t * 1.5 + phase) * 0.07;
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.56, 0], [-r * 1.02, -r * 0.38], [-r * 0.9, 0], [-r * 1.02, r * 0.38]]), main, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.save();
      c.translate(r * 0.56, 0);
      c.rotate(flutter);
      c.moveTo(0, 0);
      c.lineTo(r * 0.46, -r * 0.38);
      c.lineTo(r * 0.34, 0);
      c.lineTo(r * 0.46, r * 0.38);
      c.closePath();
      c.restore();
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.68), light, ink, 1.15);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.3, -r * 0.2);
      c.quadraticCurveTo(r * 0.2, -r * 0.5, r * 0.32, -r * 0.06);
      c.quadraticCurveTo(r * 0.34, r * 0.28, -r * 0.12, r * 0.2);
    }, accent, 1.1);
    fillShape(ctx, r, (c) => circle(c, -r * 0.38, r * 0.1, r * 0.1), extra, ink, 0.5);
    fillShape(ctx, r, (c) => circle(c, r * 0.38, r * 0.1, r * 0.1), extra, ink, 0.5);
    eyes(ctx, -r * 0.2, r * 0.2, -r * 0.06, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.14, r * 0.16, ink);
    return;
  }

  // Golden Chef (secret).
  {
    const lift = reduced ? 0 : Math.sin(t * 0.9 + phase) * r * 0.04;
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.52, -r * 0.26 + lift);
      c.quadraticCurveTo(-r * 0.72, -r * 0.9 + lift, -r * 0.28, -r * 0.94 + lift);
      c.quadraticCurveTo(0, -r * 1.24 + lift, r * 0.28, -r * 0.94 + lift);
      c.quadraticCurveTo(r * 0.72, -r * 0.9 + lift, r * 0.52, -r * 0.26 + lift);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.62, -r * 0.34 + lift, r * 1.24, r * 0.28, r * 0.1), extra ? light : light, ink);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.24, r * 0.68), main, ink, 1.1);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.62, r * 0.42);
      c.quadraticCurveTo(0, r * 0.64, r * 0.62, r * 0.42);
    }, p[3], 1.8);
    fillShape(ctx, r, (c) => poly(c, [[0, r * 0.42], [r * 0.24, r * 0.62], [0, r * 0.82], [-r * 0.24, r * 0.62]]), p[3], ink, 0.6);
    eyes(ctx, -r * 0.24, r * 0.24, r * 0.08, r * 0.09, ink);
    smile(ctx, r, 0, r * 0.3, r * 0.22, ink);
    // Calm gold ring + steam curls.
    ctx.save();
    ctx.globalAlpha = reduced ? 0.14 : 0.12 + 0.05 * Math.sin(t * 1.2);
    ctx.strokeStyle = main;
    ctx.lineWidth = Math.max(1.4, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, r * 0.12, r * 1.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (!reduced) {
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = light;
      ctx.lineWidth = Math.max(1.2, r * 0.06);
      for (let i = -1; i <= 1; i++) {
        const sway = Math.sin(t * 1.1 + i) * r * 0.08;
        ctx.beginPath();
        ctx.moveTo(i * r * 0.34, r * 0.72);
        ctx.quadraticCurveTo(i * r * 0.34 + sway, r * 0.94, i * r * 0.34, r * 1.14);
        ctx.stroke();
      }
      ctx.restore();
    }
    return;
  }
}

/* ------------------------------------------------------------------ */
/* MUSIC                                                               */
/* ------------------------------------------------------------------ */

function drawMusic(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const extra = p[3] ?? accent;

  if (form === 'cassette') {
    const turn = reduced ? 0 : t * 1.5;
    fillShape(ctx, r, (c) => rrect(c, -r * 0.86, -r * 0.56, r * 1.72, r * 1.12, r * 0.18), main, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.7, -r * 0.42, r * 1.4, r * 0.34, r * 0.1), light, ink, 0.65);
    for (const sx of [-0.34, 0.34]) {
      ctx.save();
      ctx.translate(sx * r, r * 0.14);
      ctx.rotate(turn * sx);
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.22), accent, ink, 0.7);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.14, 0);
        c.lineTo(r * 0.14, 0);
        c.moveTo(0, -r * 0.14);
        c.lineTo(0, r * 0.14);
      }, ink, 0.65);
      ctx.restore();
    }
    eyes(ctx, -r * 0.26, r * 0.26, -r * 0.26, r * 0.075, ink);
    return;
  }

  if (form === 'drum') {
    const pulse = reduced ? 0 : Math.sin(t * 1.6 + phase) * r * 0.02;
    ctx.save();
    ctx.scale(1 + pulse, 1 - pulse);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.3, -r * 0.62);
      c.lineTo(-r * 0.56, -r * 1.02);
      c.moveTo(r * 0.3, -r * 0.62);
      c.lineTo(r * 0.56, -r * 1.02);
    }, p[2], 1.5);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.74, -r * 0.44, r * 1.48, r * 1.24, r * 0.22), light, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.4, r * 0.74, r * 0.26), accent, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.6, r * 0.2);
      c.quadraticCurveTo(0, r * 0.42, r * 0.6, r * 0.2);
      c.moveTo(-r * 0.56, r * 0.52);
      c.quadraticCurveTo(0, r * 0.7, r * 0.56, r * 0.52);
    }, p[3], 0.9);
    eyes(ctx, -r * 0.24, r * 0.24, r * 0.04, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.3, r * 0.16, ink);
    ctx.restore();
    return;
  }

  if (form === 'disc') {
    const rot = reduced ? 0.2 : t * 0.35;
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.84), main === p[1] ? light : light, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.72), ink, ink, 0.7);
    ctx.save();
    ctx.rotate(rot);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = Math.max(1, r * 0.05);
    for (const rr of [0.56, 0.46]) {
      ctx.beginPath();
      ctx.arc(0, 0, r * rr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.3), extra, ink, 0.65);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.08), ink, ink, 0.3);
    eyes(ctx, -r * 0.16, r * 0.16, -r * 0.04, r * 0.06, ink);
    return;
  }

  if (form === 'phones') {
    const sway = reduced ? 0 : Math.sin(t * 1.4 + phase) * r * 0.025;
    ctx.save();
    ctx.translate(0, sway);
    line(ctx, r, (c) => {
      c.arc(0, 0, r * 0.72, Math.PI * 1.05, Math.PI * 1.95);
    }, light, 2.2);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.94, -r * 0.25, r * 0.42, r * 0.78, r * 0.16), main, ink, 1.0);
    fillShape(ctx, r, (c) => rrect(c, r * 0.52, -r * 0.25, r * 0.42, r * 0.78, r * 0.16), main, ink, 1.0);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.88, -r * 0.08, r * 0.18, r * 0.42, r * 0.08), accent, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, r * 0.7, -r * 0.08, r * 0.18, r * 0.42, r * 0.08), accent, ink, 0.6);
    eyes(ctx, -r * 0.22, r * 0.22, r * 0.06, r * 0.085, extra);
    smile(ctx, r, 0, r * 0.25, r * 0.18, extra);
    ctx.restore();
    return;
  }

  if (form === 'box') {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 0.94, r * 0.68, r * 0.4, r * 0.14), accent, ink, 1.0);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.9, -r * 0.58, r * 1.8, r * 1.2, r * 0.18), light, ink, 1.15);
    for (const sx of [-0.42, 0.42]) {
      fillShape(ctx, r, (c) => circle(c, sx * r, r * 0.06, r * 0.32), ink, ink, 0.7);
      fillShape(ctx, r, (c) => circle(c, sx * r, r * 0.06, r * 0.18), accent, ink, 0.6);
      fillShape(ctx, r, (c) => circle(c, sx * r, r * 0.06, r * 0.07), extra, ink, 0.3);
    }
    fillShape(ctx, r, (c) => rrect(c, -r * 0.2, -r * 0.4, r * 0.4, r * 0.18, r * 0.06), accent, ink, 0.5);
    return;
  }

  if (form === 'mic') {
    const glint = reduced ? 0.5 : (Math.sin(t * 1.1 + phase) + 1) * 0.5;
    fillShape(ctx, r, (c) => rrect(c, -r * 0.16, r * 0.16, r * 0.32, r * 0.72, r * 0.13), main, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.22, r * 0.62), light, ink, 1.15);
    for (let i = -2; i <= 2; i++) {
      line(ctx, r, (c) => {
        c.moveTo(i * r * 0.2, -r * 0.8);
        c.lineTo(i * r * 0.2, r * 0.34);
        c.moveTo(-r * 0.56, -r * 0.22 + i * r * 0.19);
        c.lineTo(r * 0.56, -r * 0.22 + i * r * 0.19);
      }, ink, 0.4);
    }
    fillShape(ctx, r, (c) => rrect(c, -r * 0.24, r * 0.1, r * 0.48, r * 0.16, r * 0.06), accent, ink, 0.6);
    eyes(ctx, -r * 0.2, r * 0.2, -r * 0.22, r * 0.075, ink);
    fillShape(ctx, r, (c) => rrect(c, r * 0.34, -r * 0.68, r * 0.24, r * 0.1, r * 0.04), extra, ink, 0.35);
    if (!reduced) sparkle(ctx, -r * 0.38, -r * 0.6, r * 0.09, extra, 0.35 + 0.3 * glint);
    return;
  }

  if (form === 'guitar') {
    fillShape(ctx, r, (c) => {
      c.save();
      c.translate(r * 0.45, -r * 0.56);
      c.rotate(0.45);
      c.rect(-r * 0.11, -r * 0.7, r * 0.22, r * 1.0);
      c.restore();
    }, accent, ink, 1.0);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.72, r * 0.04);
      c.quadraticCurveTo(-r * 0.96, -r * 0.34, -r * 0.58, -r * 0.38);
      c.quadraticCurveTo(-r * 0.36, -r * 0.4, -r * 0.26, -r * 0.2);
      c.quadraticCurveTo(r * 0.06, -r * 0.58, r * 0.34, -r * 0.24);
      c.quadraticCurveTo(r * 0.76, -r * 0.1, r * 0.56, r * 0.36);
      c.quadraticCurveTo(r * 0.38, r * 0.82, -r * 0.08, r * 0.68);
      c.quadraticCurveTo(-r * 0.56, r * 0.86, -r * 0.72, r * 0.04);
      c.closePath();
    }, light, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.14, r * 0.24), accent, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.14, r * 0.08), ink, ink, 0.3);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.54, r * 0.02);
      c.lineTo(r * 0.5, r * 0.02);
      c.moveTo(-r * 0.56, r * 0.18);
      c.lineTo(r * 0.5, r * 0.18);
    }, extra, 0.7);
    eyes(ctx, -r * 0.36, -r * 0.14, -r * 0.06, r * 0.065, ink);
    return;
  }

  if (form === 'sax') {
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.42, -r * 0.86);
      c.lineTo(-r * 0.14, -r * 0.86);
      c.lineTo(-r * 0.08, r * 0.36);
      c.quadraticCurveTo(-r * 0.08, r * 0.86, r * 0.34, r * 0.78);
      c.quadraticCurveTo(r * 0.7, r * 0.7, r * 0.7, r * 0.26);
      c.lineTo(r * 0.46, r * 0.26);
      c.quadraticCurveTo(r * 0.44, r * 0.48, r * 0.24, r * 0.5);
      c.quadraticCurveTo(0, r * 0.52, 0, r * 0.2);
      c.lineTo(-r * 0.08, -r * 0.86);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.58, r * 0.05, r * 0.36, r * 0.22, 0.15), light, ink, 1.0);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.6, r * 0.04, r * 0.24, r * 0.13, 0.15), ink, ink, 0.4);
    for (let i = 0; i < 3; i++) {
      fillShape(ctx, r, (c) => circle(c, -r * 0.11, -r * 0.42 + i * r * 0.25, r * 0.075), extra, ink, 0.5);
    }
    eyes(ctx, -r * 0.28, -r * 0.28, -r * 0.66, r * 0.001, ink);
    fillShape(ctx, r, (c) => circle(c, -r * 0.28, -r * 0.68, r * 0.07), ink, ink, 0.3);
    return;
  }

  if (form === 'ball') {
    const rot = reduced ? 0 : t * 0.3;
    line(ctx, r, (c) => {
      c.moveTo(0, -r * 0.9);
      c.lineTo(0, -r * 1.2);
    }, accent, 1.2);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.82), light, ink, 1.15);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(0, 0);
    for (let row = -2; row <= 2; row++) {
      for (let col = -2; col <= 2; col++) {
        if ((row + col) % 2 === 0) {
          ctx.fillStyle = rgbaMix(accent, row * 0.8 + col);
          ctx.globalAlpha = 0.42;
          ctx.fillRect(col * r * 0.32 - r * 0.14, row * r * 0.3 - r * 0.14, r * 0.28, r * 0.28);
        }
      }
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = reduced ? 0.14 : 0.12 + 0.04 * Math.sin(t * 1.2);
    ctx.fillStyle = extra;
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, r * 0.12);
    ctx.lineTo(r * 0.12, r * 0.1);
    ctx.lineTo(r * 0.56, r * 0.9);
    ctx.lineTo(-r * 0.56, r * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    eyes(ctx, -r * 0.2, r * 0.2, -r * 0.08, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.14, r * 0.16, ink);
    if (!reduced) sparkle(ctx, Math.cos(rot) * r * 0.46, Math.sin(rot) * r * 0.46, r * 0.12, extra, 0.7);
    return;
  }

  // Golden Mic (secret).
  {
    fillShape(ctx, r, (c) => rrect(c, -r * 0.2, r * 0.1, r * 0.4, r * 0.76, r * 0.14), p[0], ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.22, r * 0.64), p[0], ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.28, r * 1.12, r * 0.14, r * 0.06), p[1], ink, 0.7);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.48, -r * 0.64);
      c.lineTo(-r * 0.4, -r * 1.04);
      c.lineTo(-r * 0.16, -r * 0.82);
      c.lineTo(0, -r * 1.16);
      c.lineTo(r * 0.16, -r * 0.82);
      c.lineTo(r * 0.4, -r * 1.04);
      c.lineTo(r * 0.48, -r * 0.64);
      c.closePath();
    }, p[2], ink, 0.9);
    eyes(ctx, -r * 0.22, r * 0.22, -r * 0.22, r * 0.09, p[3]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (reduced ? 0 : t * 0.3);
      line(ctx, r, (c) => {
        c.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4 - r * 0.22);
        c.lineTo(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56 - r * 0.22);
      }, p[1], 0.55);
    }
    const oa = reduced ? 0.4 : t * 0.7;
    for (let i = 0; i < 2; i++) {
      const a = oa + i * Math.PI;
      fillShape(ctx, r, (c) => circle(c, Math.cos(a) * r * 1.02, Math.sin(a) * r * 0.7, r * 0.1), p[2], ink, 0.5);
    }
    return;
  }
}

function rgbaMix(hex: string, seed: number): string {
  // Small deterministic palette variation inside the disco ball.
  const raw = hex.replace('#', '');
  const n = Number.parseInt(raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw, 16);
  const shift = Math.abs(Math.round(seed * 40)) % 50;
  const r = Math.min(255, ((n >> 16) & 255) + shift);
  const g = Math.min(255, ((n >> 8) & 255) + shift);
  const b = Math.min(255, (n & 255) + shift);
  return `rgb(${r},${g},${b})`;
}

/* ------------------------------------------------------------------ */
/* FANTASY                                                             */
/* ------------------------------------------------------------------ */

function drawFantasy(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const extra = p[3] ?? accent;

  if (form === 'slime') {
    const squash = reduced ? 0 : Math.sin(t * 1.5 + phase) * 0.03;
    const blink = !reduced && ((t + phase) % 4) > 3.86;
    ctx.save();
    ctx.scale(1 + squash, 1 - squash);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.88, r * 0.7);
      c.quadraticCurveTo(-r * 0.9, -r * 0.1, -r * 0.4, -r * 0.56);
      c.quadraticCurveTo(0, -r * 0.78, r * 0.4, -r * 0.56);
      c.quadraticCurveTo(r * 0.9, -r * 0.1, r * 0.88, r * 0.7);
      c.quadraticCurveTo(0, r * 0.94, -r * 0.88, r * 0.7);
      c.closePath();
    }, light, ink, 1.15);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.56, -r * 0.36);
      c.quadraticCurveTo(-r * 0.4, -r * 0.86, -r * 0.14, -r * 0.58);
      c.quadraticCurveTo(0, -r * 0.94, r * 0.2, -r * 0.58);
      c.quadraticCurveTo(r * 0.46, -r * 0.88, r * 0.58, -r * 0.36);
      c.closePath();
    }, main, ink, 0.85);
    fillShape(ctx, r, (c) => circle(c, -r * 0.32, -r * 0.42, r * 0.08), extra, ink, 0.4);
    fillShape(ctx, r, (c) => circle(c, r * 0.34, -r * 0.42, r * 0.08), extra, ink, 0.4);
    eyes(ctx, -r * 0.24, r * 0.24, r * 0.08, r * 0.085, ink, blink);
    smile(ctx, r, 0, r * 0.28, r * 0.2, ink);
    ctx.restore();
    return;
  }

  if (form === 'elf') {
    const sway = reduced ? 0 : Math.sin(t * 1.4 + phase) * 0.05;
    ctx.save();
    ctx.rotate(sway);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.56, -r * 0.16], [-r * 1.06, -r * 0.64], [-r * 0.48, -r * 0.46]]), light, ink);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.56, -r * 0.16], [r * 1.06, -r * 0.64], [r * 0.48, -r * 0.46]]), light, ink);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.68), light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.68, -r * 0.1);
      c.quadraticCurveTo(-r * 0.7, -r * 0.86, 0, -r * 0.8);
      c.quadraticCurveTo(r * 0.5, -r * 0.72, r * 0.4, -r * 0.38);
      c.quadraticCurveTo(r * 0.1, -r * 0.42, -r * 0.08, -r * 0.18);
      c.quadraticCurveTo(-r * 0.34, -r * 0.26, -r * 0.68, -r * 0.1);
      c.closePath();
    }, main, ink, 0.85);
    fillShape(ctx, r, (c) => star(c, 0, -r * 0.92, r * 0.2, r * 0.09, 5), accent, ink, 0.6);
    eyes(ctx, -r * 0.24, r * 0.24, r * 0.02, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.24, r * 0.17, ink);
    ctx.restore();
    return;
  }

  if (form === 'pixie') {
    const open = reduced ? 0 : Math.abs(Math.sin(t * 1.3 + phase)) * 0.12;
    ctx.save();
    ctx.rotate(-open);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.56, -r * 0.2, r * 0.54, r * 0.28, -0.4), main, ink, 0.9);
    ctx.restore();
    ctx.save();
    ctx.rotate(open);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.56, -r * 0.2, r * 0.54, r * 0.28, 0.4), main, ink, 0.9);
    ctx.restore();
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.18, -r * 0.5);
      c.lineTo(-r * 0.3, -r * 0.86);
      c.moveTo(r * 0.18, -r * 0.5);
      c.lineTo(r * 0.3, -r * 0.86);
    }, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.66), light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 1.18);
      c.quadraticCurveTo(r * 0.26, -r * 0.96, 0, -r * 0.76);
      c.quadraticCurveTo(-r * 0.26, -r * 0.96, 0, -r * 1.18);
      c.closePath();
    }, accent, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, -r * 0.34, r * 0.12, r * 0.09), extra, ink, 0.4);
    fillShape(ctx, r, (c) => circle(c, r * 0.34, r * 0.12, r * 0.09), extra, ink, 0.4);
    eyes(ctx, -r * 0.22, r * 0.22, r * 0.04, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.26, r * 0.16, ink);
    return;
  }

  if (form === 'knight') {
    const nod = reduced ? 0 : Math.sin(t * 1.2 + phase) * r * 0.035;
    const sway = reduced ? 0 : Math.sin(t * 1.4 + phase) * 0.05;
    ctx.save();
    ctx.rotate(sway);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.12, -r * 0.78);
      c.quadraticCurveTo(r * 0.34, -r * 1.34, r * 0.62, -r * 0.9);
      c.quadraticCurveTo(r * 0.28, -r * 0.88, r * 0.14, -r * 0.66);
      c.closePath();
    }, accent, ink, 0.9);
    ctx.restore();
    ctx.save();
    ctx.translate(0, nod);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.68, -r * 0.72, r * 1.36, r * 1.44, r * 0.32), light, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.54, -r * 0.18, r * 1.08, r * 0.26, r * 0.08), ink, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.14, -r * 0.2, r * 0.28, r * 0.72, r * 0.08), ink, ink, 0.6);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.58, -r * 0.44);
      c.lineTo(r * 0.58, -r * 0.44);
    }, extra, 1.2);
    eyes(ctx, -r * 0.26, r * 0.26, -r * 0.02, r * 0.07, extra);
    ctx.restore();
    return;
  }

  if (form === 'wizard') {
    const sway = reduced ? 0 : Math.sin(t * 1.2 + phase) * 0.06;
    const glow = reduced ? 0.5 : 0.5 + 0.35 * Math.sin(t * 1.5);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.52, r * 0.06);
      c.quadraticCurveTo(-r * 0.36, r * 0.92, 0, r * 1.02);
      c.quadraticCurveTo(r * 0.36, r * 0.92, r * 0.52, r * 0.06);
      c.closePath();
    }, light, ink, 1.0);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.04, r * 0.54), accent, ink, 1.0);
    ctx.save();
    ctx.rotate(sway);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.7, -r * 0.26);
      c.quadraticCurveTo(-r * 0.36, -r * 0.92, r * 0.02, -r * 1.24);
      c.quadraticCurveTo(r * 0.1, -r * 0.78, r * 0.66, -r * 0.26);
      c.closePath();
    }, main, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.72, -r * 0.34, r * 1.44, r * 0.18, r * 0.08), main, ink, 0.8);
    ctx.globalAlpha = 0.4 + 0.3 * glow;
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.72, r * 0.11), extra, ink, 0.5);
    ctx.restore();
    eyes(ctx, -r * 0.2, r * 0.2, r * 0.04, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.26, r * 0.14, ink);
    return;
  }

  if (form === 'unicorn') {
    const sway = reduced ? 0 : Math.sin(t * 1.3 + phase) * 0.05;
    const glow = reduced ? 0.15 : 0.12 + 0.08 * Math.sin(t * 1.1);
    ctx.save();
    ctx.rotate(sway);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.54, -r * 0.2);
      c.quadraticCurveTo(-r * 1.02, -r * 0.06, -r * 0.86, r * 0.56);
      c.quadraticCurveTo(-r * 0.66, r * 0.9, -r * 0.36, r * 0.62);
      c.quadraticCurveTo(-r * 0.56, r * 0.34, -r * 0.54, -r * 0.2);
      c.closePath();
    }, main, ink, 0.9);
    ctx.restore();
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.18, -r * 0.62);
      c.lineTo(0, -r * 1.24);
      c.lineTo(r * 0.18, -r * 0.62);
      c.closePath();
    }, accent, ink, 1.0);
    ctx.save();
    ctx.globalAlpha = 0.12 + glow;
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.06, -r * 0.78);
      c.lineTo(r * 0.06, -r * 1.08);
    }, WHITE, 0.8);
    ctx.restore();
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.62, 0);
      c.quadraticCurveTo(-r * 0.64, -r * 0.8, 0, -r * 0.72);
      c.quadraticCurveTo(r * 0.62, -r * 0.72, r * 0.64, r * 0.06);
      c.quadraticCurveTo(r * 0.56, r * 0.78, 0, r * 0.78);
      c.quadraticCurveTo(-r * 0.56, r * 0.78, -r * 0.62, 0);
      c.closePath();
    }, light, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.46, r * 0.34, r * 0.24), extra, ink, 0.7);
    eyes(ctx, -r * 0.26, r * 0.26, -r * 0.06, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.46, r * 0.12, ink);
    return;
  }

  if (form === 'castle') {
    const float = reduced ? 0 : Math.sin(t * 1.2 + phase) * r * 0.03;
    const wave = reduced ? 0 : Math.sin(t * 1.3) * 0.08;
    ctx.save();
    ctx.translate(0, float);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.42, r * 1.0, r * 1.16, r * 0.12), light, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.86, -r * 0.72, r * 0.36, r * 1.46, r * 0.12), light, ink, 1.0);
    fillShape(ctx, r, (c) => rrect(c, r * 0.5, -r * 0.72, r * 0.36, r * 1.46, r * 0.12), light, ink, 1.0);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.9, -r * 0.72);
      c.lineTo(-r * 0.68, -r * 0.96);
      c.lineTo(-r * 0.46, -r * 0.72);
      c.closePath();
    }, main, ink, 0.8);
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.46, -r * 0.72);
      c.lineTo(r * 0.68, -r * 0.96);
      c.lineTo(r * 0.9, -r * 0.72);
      c.closePath();
    }, main, ink, 0.8);
    line(ctx, r, (c) => {
      c.moveTo(0, -r * 0.72);
      c.lineTo(0, -r * 1.22);
    }, ink, 0.9);
    ctx.save();
    ctx.translate(0, -r * 1.14);
    ctx.rotate(wave);
    fillShape(ctx, r, (c) => poly(c, [[0, 0], [r * 0.44, r * 0.16], [0, r * 0.32]]), accent, ink, 0.7);
    ctx.restore();
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.22, r * 0.74);
      c.lineTo(-r * 0.22, r * 0.2);
      c.quadraticCurveTo(0, -r * 0.06, r * 0.22, r * 0.2);
      c.lineTo(r * 0.22, r * 0.74);
      c.closePath();
    }, extra, ink, 0.8);
    eyes(ctx, -r * 0.16, r * 0.16, -r * 0.1, r * 0.065, ink);
    ctx.restore();
    return;
  }

  if (form === 'wyrm') {
    const open = reduced ? 0.03 : Math.sin(t * 1.3 + phase) * 0.08;
    ctx.save();
    ctx.rotate(-open);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.3, r * 0.12);
      c.lineTo(-r * 1.02, -r * 0.42);
      c.lineTo(-r * 0.86, r * 0.34);
      c.lineTo(-r * 0.52, r * 0.66);
      c.closePath();
    }, main, ink, 1.0);
    ctx.restore();
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.36, -r * 0.5);
      c.lineTo(-r * 0.56, -r * 0.98);
      c.lineTo(-r * 0.12, -r * 0.64);
      c.closePath();
    }, accent, ink, 0.9);
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.36, -r * 0.5);
      c.lineTo(r * 0.56, -r * 0.98);
      c.lineTo(r * 0.12, -r * 0.64);
      c.closePath();
    }, accent, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.72), light, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.44, r * 0.28, r * 0.3, r * 0.22, 0.15), extra, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, r * 0.12, -r * 0.16, r * 0.1), ink, ink, 0.4);
    eyes(ctx, -r * 0.28, -r * 0.28, -r * 0.12, r * 0.001, ink);
    fillShape(ctx, r, (c) => circle(c, -r * 0.26, -r * 0.1, r * 0.09), extra, ink, 0.5);
    smile(ctx, r, 0, r * 0.3, r * 0.26, ink);
    return;
  }

  if (form === 'phoenix') {
    const lift = reduced ? 0 : Math.sin(t * 1.2 + phase) * r * 0.035;
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.8, r * 0.0 - lift * 0.3, r * 0.4, r * 0.62, -0.55), main, ink, 1.0);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.8, r * 0.0 - lift * 0.3, r * 0.4, r * 0.62, 0.55), main, ink, 1.0);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.12, r * 0.62), light, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.34, -r * 0.42);
      c.lineTo(-r * 0.22, -r * 1.04);
      c.lineTo(0, -r * 0.72);
      c.lineTo(r * 0.22, -r * 1.04);
      c.lineTo(r * 0.34, -r * 0.42);
      c.closePath();
    }, accent, ink, 0.9);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.14, r * 0.4], [r * 0.14, r * 0.4], [0, r * 0.68]]), extra, ink, 0.7);
    eyes(ctx, -r * 0.22, r * 0.22, r * 0.0, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.24, r * 0.12, ink);
    if (!reduced) line(ctx, r, (c) => {
      c.moveTo(-r * 0.96, r * 0.72);
      c.quadraticCurveTo(-r * 0.4, r * 0.98, r * 0.06, r * 0.84);
    }, accent, 0.55);
    return;
  }

  // Fairy Queen (secret).
  {
    const bloom = reduced ? 0.92 : 0.92 + 0.08 * Math.sin(t * 0.9 + phase);
    const glow = reduced ? 0.18 : 0.14 + 0.05 * Math.sin(t * 1.3);
    ctx.save();
    ctx.scale(bloom, bloom);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.64, -r * 0.04, r * 0.62, r * 0.42, -0.35), accent, ink, 1.0);
    fillShape(ctx, r, (c) => ellipse(c, r * 0.64, -r * 0.04, r * 0.62, r * 0.42, 0.35), accent, ink, 1.0);
    ctx.restore();
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.58, -r * 0.2);
      c.quadraticCurveTo(-r * 0.74, r * 0.6, -r * 0.44, r * 0.88);
      c.lineTo(-r * 0.24, r * 0.24);
      c.closePath();
    }, light, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.58), p[1], ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.5, -r * 0.44);
      c.lineTo(-r * 0.36, -r * 1.0);
      c.lineTo(-r * 0.14, -r * 0.68);
      c.lineTo(0, -r * 1.1);
      c.lineTo(r * 0.14, -r * 0.68);
      c.lineTo(r * 0.36, -r * 1.0);
      c.lineTo(r * 0.5, -r * 0.44);
      c.closePath();
    }, extra, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.5, r * 0.11), accent, ink, 0.5);
    eyes(ctx, -r * 0.22, r * 0.22, -r * 0.02, r * 0.085, ink);
    smile(ctx, r, 0, r * 0.22, r * 0.16, ink);
    ctx.save();
    ctx.globalAlpha = glow;
    ctx.strokeStyle = extra;
    ctx.lineWidth = Math.max(1.4, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, r * 0.1, r * 1.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }
}

/* ------------------------------------------------------------------ */
/* ROBOT                                                               */
/* ------------------------------------------------------------------ */

function drawRobot(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const light = p[0];
  const main = p[1];
  const accent = p[2];
  const extra = p[3] ?? accent;
  const blink = !reduced && ((t + phase) % 3) > 2.9;

  if (form === 'tin') {
    line(ctx, r, (c) => {
      c.moveTo(0, -r * 0.54);
      c.lineTo(0, -r * 0.92);
    }, ink, 1.0);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.96, r * 0.12), blink ? main : accent, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.72, -r * 0.54, r * 1.44, r * 1.34, r * 0.2), light, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.54, -r * 0.22, r * 1.08, r * 0.36, r * 0.12), main, ink, 0.75);
    eyes(ctx, -r * 0.24, r * 0.24, -r * 0.04, r * 0.085, WHITE);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.36, r * 0.36);
      c.lineTo(r * 0.36, r * 0.36);
    }, ink, 0.85);
    return;
  }

  if (form === 'toast') {
    const rise = reduced ? 0 : Math.abs(Math.sin(t * 1.3 + phase)) * r * 0.04;
    fillShape(ctx, r, (c) => rrect(c, -r * 0.7, -r * 0.18 + rise, r * 0.36, r * 0.52, r * 0.08), main, ink, 0.85);
    fillShape(ctx, r, (c) => rrect(c, r * 0.28, -r * 0.18 - rise * 0.5, r * 0.4, r * 0.52, r * 0.08), accent, ink, 0.85);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.82, -r * 0.1, r * 1.64, r * 1.1, r * 0.2), light, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, r * 0.2, r * 1.0, r * 0.22, r * 0.08), main, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.24, r * 0.64, r * 0.48, r * 0.14, r * 0.06), main, ink, 0.6);
    eyes(ctx, -r * 0.24, r * 0.24, r * 0.48, r * 0.08, ink);
    smile(ctx, r, 0, r * 0.28, r * 0.12, ink);
    return;
  }

  if (form === 'vac') {
    const turn = reduced ? 0 : Math.sin(t * 1.1 + phase) * 0.06;
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.16, r * 0.92, r * 0.68), light, ink, 1.15);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.88, r * 0.12);
      c.quadraticCurveTo(-r * 0.92, r * 0.54, -r * 0.46, r * 0.68);
      c.lineTo(r * 0.46, r * 0.68);
      c.quadraticCurveTo(r * 0.92, r * 0.54, r * 0.88, r * 0.12);
      c.closePath();
    }, main, ink, 0.8);
    ctx.save();
    ctx.translate(0, -r * 0.08);
    ctx.rotate(turn);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.34), extra, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.17), ink, ink, 0.4);
    fillShape(ctx, r, (c) => circle(c, r * 0.07, -r * 0.07, r * 0.05), WHITE, ink, 0.2);
    ctx.restore();
    fillShape(ctx, r, (c) => rrect(c, -r * 0.2, -r * 0.82, r * 0.4, r * 0.28, r * 0.1), main, ink, 0.75);
    return;
  }

  if (form === 'clock') {
    const hand = reduced ? 0.4 : t * 0.35;
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.58, -r * 0.18);
      c.lineTo(r * 0.96, -r * 0.36);
      c.lineTo(r * 0.96, r * 0.36);
      c.lineTo(r * 0.58, r * 0.18);
      c.closePath();
    }, accent, ink, 0.9);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.78), light, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.58), main, ink, 0.75);
    line(ctx, r, (c) => {
      c.moveTo(0, 0);
      c.lineTo(Math.cos(hand - Math.PI / 2) * r * 0.36, Math.sin(hand - Math.PI / 2) * r * 0.36);
      c.moveTo(0, 0);
      c.lineTo(Math.cos(hand * 2.2) * r * 0.24, Math.sin(hand * 2.2) * r * 0.24);
    }, ink, 0.8);
    eyes(ctx, -r * 0.28, r * 0.28, -r * 0.3, r * 0.065, ink);
    smile(ctx, r, 0, r * 0.36, r * 0.12, ink);
    return;
  }

  if (form === 'drone') {
    const hover = reduced ? 0 : Math.sin(t * 1.4 + phase) * r * 0.04;
    ctx.save();
    ctx.translate(0, hover);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.36, -r * 0.4);
      c.lineTo(-r * 0.82, -r * 0.58);
      c.moveTo(r * 0.36, -r * 0.4);
      c.lineTo(r * 0.82, -r * 0.58);
    }, ink, 1.0);
    line(ctx, r, (c) => {
      c.moveTo(-r * 1.04, -r * 0.62);
      c.lineTo(-r * 0.6, -r * 0.54);
      c.moveTo(r * 0.6, -r * 0.54);
      c.lineTo(r * 1.04, -r * 0.62);
    }, accent, 1.7);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.56, -r * 0.28, r * 1.12, r * 0.76, r * 0.24), light, ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.28), main, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.15), accent, ink, 0.5);
    fillShape(ctx, r, (c) => circle(c, -r * 0.06, r * 0.02, r * 0.045), WHITE, ink, 0.2);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.3, r * 0.56, r * 0.6, r * 0.12, r * 0.06), main, ink, 0.5);
    ctx.restore();
    return;
  }

  if (form === 'sat') {
    const tilt = reduced ? 0 : Math.sin(t * 1.2 + phase) * 0.04;
    ctx.save();
    ctx.rotate(tilt);
    fillShape(ctx, r, (c) => rrect(c, -r * 1.18, -r * 0.34, r * 0.52, r * 0.68, r * 0.08), main, ink, 0.9);
    fillShape(ctx, r, (c) => rrect(c, r * 0.66, -r * 0.34, r * 0.52, r * 0.68, r * 0.08), main, ink, 0.9);
    line(ctx, r, (c) => {
      c.moveTo(-r * 1.0, -r * 0.34);
      c.lineTo(-r * 1.0, r * 0.34);
      c.moveTo(-r * 0.84, -r * 0.34);
      c.lineTo(-r * 0.84, r * 0.34);
      c.moveTo(r * 0.84, -r * 0.34);
      c.lineTo(r * 0.84, r * 0.34);
      c.moveTo(r * 1.0, -r * 0.34);
      c.lineTo(r * 1.0, r * 0.34);
    }, ink, 0.45);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.44, -r * 0.52, r * 0.88, r * 0.96, r * 0.14), light, ink, 1.1);
    eyes(ctx, -r * 0.18, r * 0.18, -r * 0.12, r * 0.075, ink);
    smile(ctx, r, 0, r * 0.14, r * 0.14, ink);
    ctx.restore();
    fillShape(ctx, r, (c) => ellipse(c, r * 0.22, -r * 0.82, r * 0.34, r * 0.2, -0.35), accent, ink, 0.9);
    line(ctx, r, (c) => {
      c.moveTo(r * 0.12, -r * 0.74);
      c.lineTo(r * 0.04, -r * 0.44);
    }, ink, 0.8);
    return;
  }

  if (form === 'droid') {
    const sweep = reduced ? 0.5 : (Math.sin(t * 1.3 + phase) + 1) * 0.5;
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.7, r * 0.84);
      c.quadraticCurveTo(-r * 0.76, r * 0.12, -r * 0.36, r * 0.04);
      c.lineTo(r * 0.36, r * 0.04);
      c.quadraticCurveTo(r * 0.76, r * 0.12, r * 0.7, r * 0.84);
      c.closePath();
    }, main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.12, r * 0.28, r * 0.24, r * 0.38, r * 0.08), accent, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.58, -r * 0.72, r * 1.16, r * 0.68, r * 0.24), light, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.42, -r * 0.48, r * 0.84, r * 0.22, r * 0.09), ink, ink, 0.6);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.3 + sweep * r * 0.44, -r * 0.4, r * 0.16, r * 0.08, r * 0.04), accent, ink, 0.3);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.88, r * 0.2, r * 0.26, r * 0.52, r * 0.12), light, ink, 0.9);
    fillShape(ctx, r, (c) => rrect(c, r * 0.62, r * 0.2, r * 0.26, r * 0.52, r * 0.12), light, ink, 0.9);
    return;
  }

  if (form === 'mech') {
    const glow = reduced ? 0.5 : 0.5 + 0.35 * Math.sin(t * 1.6 + phase);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.96, r * 0.08, r * 0.48, r * 0.86, r * 0.16), light, ink, 1.0);
    fillShape(ctx, r, (c) => rrect(c, r * 0.48, r * 0.08, r * 0.48, r * 0.86, r * 0.16), light, ink, 1.0);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.66, -r * 0.1, r * 1.32, r * 1.12, r * 0.22), main, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.36, -r * 0.82, r * 0.72, r * 0.64, r * 0.2), light, ink, 1.1);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.24, -r * 0.62, r * 0.48, r * 0.2, r * 0.08), accent, ink, 0.6);
    eyes(ctx, -r * 0.52, r * 0.52, -r * 0.06, r * 0.07, accent);
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.3 * glow;
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.42, r * 0.16), accent, ink, 0.5);
    ctx.restore();
    fillShape(ctx, r, (c) => rrect(c, -r * 0.26, r * 0.72, r * 0.52, r * 0.2, r * 0.08), light, ink, 0.7);
    return;
  }

  if (form === 'titan') {
    const glow = reduced ? 0.5 : (Math.sin(t * 1.2 + phase) + 1) * 0.5;
    fillShape(ctx, r, (c) => rrect(c, -r * 0.94, r * 0.16, r * 0.48, r * 1.02, r * 0.16), light, ink, 1.0);
    fillShape(ctx, r, (c) => rrect(c, r * 0.46, r * 0.16, r * 0.48, r * 1.02, r * 0.16), light, ink, 1.0);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.64, -r * 0.14, r * 1.28, r * 1.14, r * 0.2), light, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.4, -r * 0.76, r * 0.8, r * 0.56, r * 0.18), main, ink, 1.1);
    eyes(ctx, -r * 0.18, r * 0.18, -r * 0.48, r * 0.085, extra);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.34, r * 0.22, r * 0.3, r * 0.3, r * 0.08), glow > 0.5 ? main : accent, ink, 0.7);
    fillShape(ctx, r, (c) => rrect(c, r * 0.04, r * 0.22, r * 0.3, r * 0.3, r * 0.08), glow > 0.5 ? accent : main, ink, 0.7);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.08, -r * 0.16, r * 0.16, r * 0.18, r * 0.05), accent, ink, 0.5);
    ctx.save();
    ctx.globalAlpha = 0.16 + (reduced ? 0 : 0.05 * Math.sin(t * 1.1));
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.4, r * 0.07);
    ctx.beginPath();
    ctx.ellipse(0, r * 1.02, r * 1.1, r * 0.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Omega Core (secret).
  {
    const spin = reduced ? 0.3 : t * 0.5;
    const pulse = reduced ? 0 : Math.sin(t * 1.25 + phase);
    line(ctx, r, (c) => {
      c.ellipse(0, 0, r * 1.22, r * 0.46, spin, 0, Math.PI * 2);
      c.ellipse(0, 0, r * 1.22, r * 0.46, -spin, 0, Math.PI * 2);
    }, p[2], 1.4);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.76), p[0], ink, 1.15);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.52), p[1], ink, 0.7);
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.28), p[2], ink, 0.6);
    eyes(ctx, -r * 0.2, r * 0.2, -r * 0.04, r * 0.085, p[3]);
    smile(ctx, r, 0, r * 0.18, r * 0.16, p[3]);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.46, -r * 0.7);
      c.lineTo(-r * 0.38, -r * 1.06);
      c.lineTo(-r * 0.14, -r * 0.84);
      c.lineTo(0, -r * 1.16);
      c.lineTo(r * 0.14, -r * 0.84);
      c.lineTo(r * 0.38, -r * 1.06);
      c.lineTo(r * 0.46, -r * 0.7);
      c.closePath();
    }, p[2], ink, 0.85);
    ctx.save();
    ctx.globalAlpha = 0.16 + (reduced ? 0 : 0.05 * pulse);
    ctx.strokeStyle = p[0];
    ctx.lineWidth = Math.max(1.4, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const oa = reduced ? 0.5 : t * 0.7;
    for (let i = 0; i < 2; i++) {
      const a = oa + i * Math.PI;
      fillShape(ctx, r, (c) => circle(c, Math.cos(a) * r * 1.02, Math.sin(a) * r * 0.7, r * 0.1), p[2], ink, 0.5);
    }
    return;
  }
}

export function drawWave2Character(
  ctx: CanvasRenderingContext2D,
  category: string,
  form: string,
  palette: Palette,
  ink: string,
  radius: number,
  time: number,
  reduced: boolean,
  phase: number,
): void {
  if (category === 'sports') drawSports(ctx, form, palette, ink, radius, time, reduced, phase);
  else if (category === 'food') drawFood(ctx, form, palette, ink, radius, time, reduced, phase);
  else if (category === 'music') drawMusic(ctx, form, palette, ink, radius, time, reduced, phase);
  else if (category === 'fantasy') drawFantasy(ctx, form, palette, ink, radius, time, reduced, phase);
  else drawRobot(ctx, form, palette, ink, radius, time, reduced, phase);
}
