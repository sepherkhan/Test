/**
 * CRATE WAVE 4 code-drawn character art (PICKLEBALL).
 *
 * Canvas 2D only: flat colours, dark ink outline, two dot eyes and calm tile
 * loops (2.4-3.2 s). Run effects sit behind the body, fade over 0.6-1.2 s and
 * stay at 25% alpha or less. No shadowBlur, no images, no additive blending.
 * Reduce Motion: still tile and no run effects.
 */

type PathFn = (ctx: CanvasRenderingContext2D) => void;
type Palette = readonly string[];

const TAU = Math.PI * 2;
const WHITE = '#ffffff';
const deg = (d: number): number => (d * Math.PI) / 180;

export interface Wave4DrawOptions {
  /** Run time in seconds. Defined during play; undefined on tiles and icons. */
  runTime?: number;
  /** Paddle lift in pixels for the Dink Legend reveal only (0 in play and tiles). */
  paddleLift?: number;
}

function stroke(ctx: CanvasRenderingContext2D, r: number, color: string, width = 1): void {
  // 2 px ink outline at the 56 px base circle (r = 28), 1.3 px floor for small tiles.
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

function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number, points: number, rot = 0): void {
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

function wavyPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, rad: number, amp: number, lobes: number): void {
  const steps = 40;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * TAU;
    const rr = rad * (1 + amp * Math.sin(lobes * a));
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function sparkShape(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, a: number): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(0.25, a));
  ctx.translate(x, y);
  ctx.beginPath();
  starPath(ctx, 0, 0, size, size * 0.34, 4);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, color: string, a = 1): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(0.25, a));
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.01, rad), 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/**
 * Two dot eyes: 4 px at 56 px base (r = 28), 10 px apart.
 * At the 48 px icon (r = 24, 0.857x): 3 px eyes, 8 px apart.
 */
function eyes(
  ctx: CanvasRenderingContext2D,
  r: number,
  cx: number,
  cy: number,
  color: string,
  blink = false,
  calm = false,
): void {
  const icon = r <= 24;
  const rad = icon ? Math.max(0.75, r * 0.0625) : r * 0.071;
  const half = icon ? r * 0.1667 : r * 0.1786;
  for (const x of [cx - half, cx + half]) {
    if (blink) {
      ctx.beginPath();
      rrect(ctx, x - rad * 1.05, cy - rad * 0.28, rad * 2.1, rad * 0.56, rad * 0.28);
      ctx.fillStyle = color;
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(x, cy, rad, rad * 1.08, 0, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    if (!icon && !calm) {
      ctx.beginPath();
      ctx.arc(x - rad * 0.3, cy - rad * 0.34, Math.max(0.6, rad * 0.28), 0, TAU);
      ctx.fillStyle = WHITE;
      ctx.fill();
    }
  }
}

function osc(t: number, period: number, phase = 0): number {
  return Math.sin((t / period) * TAU + phase);
}

/* ------------------------------------------------------------------ */
/* Run effects (behind the body, fade 0.6-1.2 s, alpha <= 0.2)         */
/* ------------------------------------------------------------------ */

function runFade(runTime: number, duration: number, offset: number): { k: number; env: number } {
  const k = (((runTime / duration + offset) % 1) + 1) % 1;
  return { k, env: Math.sin(Math.PI * k) };
}

function runRing(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, color: string, a: number, width = 1): void {
  ctx.save();
  ctx.globalAlpha = Math.min(0.2, a);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.01, rad), 0, TAU);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function runSquare(ctx: CanvasRenderingContext2D, x: number, y: number, half: number, color: string, a: number): void {
  ctx.save();
  ctx.globalAlpha = Math.min(0.2, a);
  ctx.beginPath();
  ctx.rect(x - half, y - half, half * 2, half * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.1, half * 0.42);
  ctx.stroke();
  ctx.restore();
}

function runDash(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, color: string, a: number, width: number): void {
  ctx.save();
  ctx.globalAlpha = Math.min(0.2, a);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawWave4Run(ctx: CanvasRenderingContext2D, form: string, p: Palette, r: number, runTime: number): void {
  const body = p[0];
  const light = p[2];
  const accent = p[3];
  const glow = p[4] ?? p[0];

  switch (form) {
    case 'paddle': {
      // Two lime motes drift back 8 px, 0.8 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.8, i * 0.5 + 0.05);
        const x = r * (0.08 - 0.2857 * k);
        const y = r * (0.12 + i * 0.24);
        dot(ctx, x, y, r * 0.075, body, env * 0.2);
      }
      return;
    }
    case 'dinkdot': {
      // Two yellow dots, 0.6 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.6, i * 0.5 + 0.06);
        dot(ctx, -r * (0.14 + 0.42 * k), r * (0.08 + i * 0.22), r * 0.07, body, env * 0.2);
      }
      return;
    }
    case 'netnewbie': {
      // Two cyan net-square puffs, 0.9 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.9, i * 0.5 + 0.08);
        runSquare(ctx, -r * (0.18 + 0.4 * k), r * (0.04 + i * 0.26), r * (0.1 + 0.03 * k), light, env * 0.2);
      }
      return;
    }
    case 'kitchenkeeper': {
      // Two orange dashes low, 0.7 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.7, i * 0.5 + 0.05);
        runDash(ctx, -r * (0.2 + 0.38 * k), r * (0.46 + i * 0.13), r * 0.24, body, env * 0.2, Math.max(1.4, r * 0.075));
      }
      return;
    }
    case 'servestar': {
      // Two gold star bits, 0.9 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.9, i * 0.5 + 0.07);
        sparkShape(ctx, -r * (0.18 + 0.4 * k), r * (0.04 - 0.18 * k + i * 0.22), r * 0.095, glow, env * 0.2);
      }
      return;
    }
    case 'rallyduo': {
      // One blue and one pink dot bounce low, 0.8 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.8, i * 0.5 + 0.04);
        const x = -r * (0.16 + 0.36 * k);
        const y = r * 0.42 - Math.abs(Math.sin(Math.PI * k)) * r * 0.26 - i * r * 0.08;
        dot(ctx, x, y, r * 0.07, i === 0 ? body : accent, env * 0.2);
      }
      return;
    }
    case 'smashslice': {
      // Two green slice arcs, 0.7 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.7, i * 0.5 + 0.05);
        ctx.save();
        ctx.globalAlpha = Math.min(0.2, env * 0.2);
        ctx.strokeStyle = i === 0 ? body : light;
        ctx.lineWidth = Math.max(1.4, r * 0.07);
        ctx.lineCap = 'round';
        const x = -r * (0.16 + 0.4 * k);
        const y = r * (0.1 + i * 0.24);
        ctx.beginPath();
        ctx.moveTo(x + r * 0.12, y - r * 0.16);
        ctx.quadraticCurveTo(x - r * 0.2, y, x + r * 0.1, y + r * 0.18);
        ctx.stroke();
        ctx.restore();
      }
      return;
    }
    case 'courtcrown': {
      // Two blue court-line streaks low, 1.0 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 1.0, i * 0.5 + 0.06);
        runDash(ctx, -r * (0.2 + 0.45 * k), r * (0.46 + i * 0.12), r * 0.32, accent, env * 0.2, Math.max(1.4, r * 0.065));
      }
      return;
    }
    case 'picklepower': {
      // Two lime pips rise, 0.8 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.8, i * 0.5 + 0.05);
        dot(ctx, r * (i === 0 ? -0.24 : 0.24), r * (0.36 - 0.62 * k), r * 0.065, glow, env * 0.2);
      }
      return;
    }
    case 'dinklegend': {
      // Two gold ball motes rise and one gold ring opens, 1.2 s.
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 1.2, i * 0.5 + 0.05);
        dot(ctx, r * (i === 0 ? -0.32 : 0.32), r * (0.32 - 0.72 * k), r * 0.065, glow, env * 0.2);
      }
      const rk = (((runTime / 1.2) % 1) + 1) % 1;
      runRing(ctx, 0, 0, r * (32 / 28) * rk, glow, Math.min(0.2, (1 - rk) * 0.4), Math.max(1.2, r * 0.055));
      return;
    }
    default:
      return;
  }
}

/* ------------------------------------------------------------------ */
/* PICKLEBALL                                                          */
/* ------------------------------------------------------------------ */

function drawPickleball(
  ctx: CanvasRenderingContext2D,
  form: string,
  p: Palette,
  ink: string,
  r: number,
  t: number,
  reduced: boolean,
  phase: number,
  paddleLift: number,
): void {
  const body = p[0];
  const shade = p[1];
  const light = p[2];
  const accent = p[3];
  const glow = p[4] ?? p[0];
  const icon = r <= 24;

  if (form === 'paddle') {
    // Tile 2.8 s: rocks 4 degrees each way, ball dot bobs 2 px.
    const rock = reduced ? 0 : osc(t, 2.8, phase) * deg(4);
    const bob = reduced ? 0 : osc(t, 2.8, phase + 0.8) * r * (2 / 28);
    ctx.save();
    ctx.translate(0, r * 0.04);
    ctx.rotate(rock);
    // Short handle.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.11, r * 0.38, r * 0.22, r * 0.38, r * 0.09), shade, ink, 0.95);
    // Rounded paddle face.
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.12, r * 0.6, r * 0.62), body, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.08, r * 0.38, r * 0.28), shade, ink, 0.45);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.1, -r * 0.24, r * 0.32, r * 0.28), light, ink, 0.35);
    if (!icon) {
      // Blue edge band.
      line(ctx, r, (c) => ellipse(c, 0, -r * 0.12, r * 0.54, r * 0.56), accent, 1.9);
    }
    eyes(ctx, r, 0, -r * 0.18, ink);
    ctx.restore();
    // Ball dot bobs at the upper right.
    fillShape(ctx, r, (c) => circle(c, r * 0.62, -r * 0.52 + bob, r * 0.15), glow, ink, 0.75);
    dot(ctx, r * 0.62 - r * 0.04, -r * 0.52 + bob - r * 0.04, r * 0.09, light, 0.2);
    return;
  }

  if (form === 'dinkdot') {
    // Tile 2.4 s: sway 3 px, one hole blinks.
    const sway = reduced ? 0 : osc(t, 2.4, phase) * r * (3 / 28);
    const holeBlink = !reduced && Math.sin((t / 2.4) * TAU + phase + 1.1) > 0.72;
    ctx.save();
    ctx.translate(sway, 0);
    if (!icon) {
      // Tiny side arms.
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.62, r * 0.06, r * 0.14, r * 0.07, -0.3), body, ink, 0.75);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.62, r * 0.06, r * 0.14, r * 0.07, 0.3), body, ink, 0.75);
    }
    // Round perforated ball.
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.58), body, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.26, r * 0.36, r * 0.2), shade, ink, 0.4);
    // Five holes normally; two holes on the 48 px icon.
    const holes: Array<[number, number]> = icon
      ? [[-r * 0.32, r * 0.26], [r * 0.32, r * 0.26]]
      : [
          [0, -r * 0.4],
          [-r * 0.36, -r * 0.12],
          [r * 0.36, -r * 0.12],
          [-r * 0.3, r * 0.3],
          [r * 0.3, r * 0.3],
        ];
    holes.forEach(([hx, hy], index) => {
      if (!icon && index === 0 && holeBlink) {
        line(ctx, r, (c) => {
          c.moveTo(hx - r * 0.07, hy);
          c.lineTo(hx + r * 0.07, hy);
        }, shade, 1.4);
        return;
      }
      ctx.beginPath();
      ctx.ellipse(hx, hy, r * 0.085, r * 0.095, 0, 0, TAU);
      ctx.fillStyle = shade;
      ctx.fill();
    });
    eyes(ctx, r, 0, -r * 0.04, ink);
    ctx.restore();
    return;
  }

  if (form === 'netnewbie') {
    // Tile 3.0 s: net sways 2 px, tape eyes blink.
    const sway = reduced ? 0 : osc(t, 3.0, phase) * r * (2 / 28);
    const blink = !reduced && Math.sin((t / 3.0) * TAU + phase * 1.3) > 0.9;
    ctx.save();
    ctx.translate(sway, 0);
    // Rounded net panel.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.52, -r * 0.44, r * 1.04, r * 0.96, r * 0.16), body, ink, 1.15);
    // Three mesh lines normally; keep one on the 48 px icon.
    const meshX = icon ? [0] : [-r * 0.26, 0, r * 0.26];
    for (const mx of meshX) {
      line(ctx, r, (c) => {
        c.moveTo(mx, -r * 0.2);
        c.lineTo(mx, r * 0.44);
      }, shade, 0.85);
    }
    // Top tape.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.6, -r * 0.66, r * 1.2, r * 0.26, r * 0.11), accent, ink, 1.05);
    eyes(ctx, r, 0, -r * 0.53, ink, blink);
    ctx.restore();
    return;
  }

  if (form === 'kitchenkeeper') {
    // Tile 2.6 s: rises 2 px and settles, line widens 2 px.
    const cycle = (1 - Math.cos((t / 2.6) * TAU)) / 2;
    const lift = reduced ? 0 : cycle * r * (2 / 28);
    const widen = reduced ? 0 : cycle * r * (1 / 28);
    // Blue kitchen line at its feet.
    fillShape(
      ctx,
      r,
      (c) => rrect(c, -r * 0.5 - widen, r * 0.6, r * 1.0 + widen * 2, r * 0.13, r * 0.065),
      accent,
      ink,
      0.85,
    );
    ctx.save();
    ctx.translate(0, -lift);
    // Orange kitchen-zone face.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.5, -r * 0.28, r * 1.0, r * 0.86, r * 0.28), body, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.28, r * 0.32, r * 0.18), shade, ink, 0.4);
    if (!icon) {
      // Small chef hat.
      fillShape(ctx, r, (c) => circle(c, -r * 0.2, -r * 0.52, r * 0.18), light, ink, 0.8);
      fillShape(ctx, r, (c) => circle(c, r * 0.2, -r * 0.52, r * 0.18), light, ink, 0.8);
      fillShape(ctx, r, (c) => circle(c, 0, -r * 0.64, r * 0.2), light, ink, 0.8);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 0.48, r * 0.68, r * 0.16, r * 0.07), light, ink, 0.75);
    }
    eyes(ctx, r, 0, -r * 0.02, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.1, r * 0.2);
      c.quadraticCurveTo(0, r * 0.27, r * 0.1, r * 0.2);
    }, ink, 0.7);
    ctx.restore();
    return;
  }

  if (form === 'servestar') {
    // Tile 2.8 s: turns 5 degrees each way, ball arcs 2 px.
    const turn = reduced ? 0 : osc(t, 2.8, phase) * deg(5);
    const arc = reduced ? 0 : osc(t, 2.8, phase + 1.0);
    const ballX = arc * r * (2 / 28);
    const ballY = -r * 0.78 - (1 - Math.abs(arc)) * r * (0.6 / 28);
    ctx.save();
    ctx.rotate(turn);
    // Five-point star.
    fillShape(ctx, r, (c) => starPath(c, 0, 0, r * 0.62, r * 0.34, 5), body, ink, 1.15);
    fillShape(ctx, r, (c) => starPath(c, 0, r * 0.08, r * 0.32, r * 0.18, 5), light, ink, 0.35);
    eyes(ctx, r, 0, -r * 0.04, ink);
    ctx.restore();
    // Small ball above the top point (seam dropped on the 48 px icon).
    fillShape(ctx, r, (c) => circle(c, ballX, ballY, r * 0.14), light, ink, 0.7);
    if (!icon) {
      line(ctx, r, (c) => {
        c.moveTo(ballX - r * 0.1, ballY + r * 0.03);
        c.quadraticCurveTo(ballX, ballY - r * 0.08, ballX + r * 0.1, ballY + r * 0.03);
      }, accent, 0.75);
    }
    return;
  }

  if (form === 'rallyduo') {
    // Tile 2.6 s: paddles tap apart and together 2 px, slow.
    const tap = reduced ? 0 : osc(t, 2.6, phase) * r * (2 / 28);
    if (!icon) {
      // Handles cross below the heads.
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.2, -r * 0.02);
        c.lineTo(r * 0.24, r * 0.68);
      }, ink, 2.4);
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.2, -r * 0.02);
        c.lineTo(r * 0.24, r * 0.68);
      }, body, 1.5);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.2, -r * 0.02);
        c.lineTo(-r * 0.24, r * 0.68);
      }, ink, 2.4);
      line(ctx, r, (c) => {
        c.moveTo(r * 0.2, -r * 0.02);
        c.lineTo(-r * 0.24, r * 0.68);
      }, accent, 1.5);
    }
    // Blue paddle head (left) and pink paddle head (right).
    ctx.save();
    ctx.translate(-r * 0.33 - tap, -r * 0.24);
    ctx.rotate(-0.28);
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.33, r * 0.39), body, ink, 1.05);
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.23, r * 0.28), light, ink, 0.35);
    ctx.restore();
    ctx.save();
    ctx.translate(r * 0.33 + tap, -r * 0.24);
    ctx.rotate(0.28);
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.33, r * 0.39), accent, ink, 1.05);
    fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.23, r * 0.28), light, ink, 0.35);
    ctx.restore();
    // Two-eye face at the crossing.
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.06, r * 0.3), light, ink, 1.0);
    eyes(ctx, r, 0, r * 0.04, ink);
    return;
  }

  if (form === 'smashslice') {
    // Tile 2.8 s: tilts 4 degrees each way, seeds blink in turn.
    const tilt = reduced ? 0 : osc(t, 2.8, phase) * deg(4);
    ctx.save();
    ctx.rotate(tilt);
    if (!icon) {
      // Short smash lines outside the slice.
      const smash: Array<[number, number, number, number]> = [
        [r * 0.68, -r * 0.42, r * 0.86, -r * 0.56],
        [r * 0.78, -r * 0.12, r * 0.94, -r * 0.16],
        [-r * 0.76, r * 0.2, -r * 0.92, r * 0.26],
      ];
      for (const [x1, y1, x2, y2] of smash) {
        line(ctx, r, (c) => {
          c.moveTo(x1, y1);
          c.lineTo(x2, y2);
        }, accent, 1.05);
      }
    }
    // Round wavy pickle slice with a lighter center.
    fillShape(ctx, r, (c) => wavyPath(c, 0, 0, r * 0.56, 0.075, 10), body, ink, 1.15);
    fillShape(ctx, r, (c) => wavyPath(c, 0, 0, r * 0.41, 0.06, 10), light, ink, 0.45);
    // Three seeds; each blinks in turn on the tile loop.
    const seeds: Array<[number, number]> = [
      [-r * 0.25, r * 0.2],
      [0, r * 0.31],
      [r * 0.25, r * 0.2],
    ];
    seeds.forEach(([sx, sy], index) => {
      const seedCycle = (((t / 2.8 + index / 3) % 1) + 1) % 1;
      const open = reduced || seedCycle > 0.18;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * (open ? 0.07 : 0.025), r * (open ? 0.1 : 0.035), index === 0 ? -0.3 : index === 2 ? 0.3 : 0, 0, TAU);
      ctx.fillStyle = shade;
      ctx.fill();
    });
    eyes(ctx, r, 0, -r * 0.08, ink);
    ctx.restore();
    return;
  }

  if (form === 'courtcrown') {
    // Tile 3.0 s: floats 2 px, ball settles 1 px.
    const float = reduced ? 0 : osc(t, 3.0, phase) * r * (2 / 28);
    const settle = reduced ? 0 : osc(t, 3.0, phase + 1.2) * r * (1 / 28);
    if (!icon) {
      // Blue court-line base.
      fillShape(ctx, r, (c) => rrect(c, -r * 0.6, r * 0.46, r * 1.2, r * 0.14, r * 0.07), accent, ink, 0.85);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.035, r * 0.4, r * 0.07, r * 0.28, r * 0.03), accent, ink, 0.55);
    }
    ctx.save();
    ctx.translate(0, -float);
    // Gold crown with three points.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.48, r * 0.36);
      c.lineTo(-r * 0.46, -r * 0.26);
      c.lineTo(-r * 0.22, -r * 0.1);
      c.lineTo(0, -r * 0.52);
      c.lineTo(r * 0.22, -r * 0.1);
      c.lineTo(r * 0.46, -r * 0.26);
      c.lineTo(r * 0.48, r * 0.36);
      c.closePath();
    }, body, ink, 1.15);
    fillShape(ctx, r, (c) => rrect(c, -r * 0.44, r * 0.18, r * 0.88, r * 0.14, r * 0.06), light, ink, 0.45);
    // Blue gems on the crown points.
    for (const [gx, gy] of [[-r * 0.4, -r * 0.18], [0, -r * 0.42], [r * 0.4, -r * 0.18]] as Array<[number, number]>) {
      fillShape(ctx, r, (c) => circle(c, gx, gy, r * 0.055), accent, ink, 0.4);
    }
    eyes(ctx, r, 0, r * 0.02, ink);
    // Tiny ball on top.
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.7 + settle, r * 0.13), light, ink, 0.65);
    if (!icon) {
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.09, -r * 0.7 + settle);
        c.quadraticCurveTo(0, -r * 0.76 + settle, r * 0.09, -r * 0.7 + settle);
      }, accent, 0.65);
    }
    ctx.restore();
    return;
  }

  if (form === 'picklepower') {
    // Tile 2.6 s: squashes 4% and returns, no bounce.
    const squash = reduced ? 0 : 0.04 * ((1 - Math.cos((t / 2.6) * TAU)) / 2);
    ctx.save();
    ctx.scale(1 + squash, 1 - squash);
    if (!icon) {
      // Soft arms.
      for (const side of [-1, 1]) {
        line(ctx, r, (c) => {
          c.moveTo(side * r * 0.32, r * 0.02);
          c.quadraticCurveTo(side * r * 0.58, r * 0.1, side * r * 0.54, r * 0.32);
        }, ink, 1.8);
        line(ctx, r, (c) => {
          c.moveTo(side * r * 0.32, r * 0.02);
          c.quadraticCurveTo(side * r * 0.58, r * 0.1, side * r * 0.54, r * 0.32);
        }, body, 1.15);
      }
      // Tiny paddle in the right hand.
      ctx.save();
      ctx.translate(r * 0.6, r * 0.24);
      ctx.rotate(0.35);
      fillShape(ctx, r, (c) => rrect(c, -r * 0.035, 0, r * 0.07, r * 0.26, r * 0.03), shade, ink, 0.65);
      fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.12, r * 0.14, r * 0.18), accent, ink, 0.8);
      ctx.restore();
    }
    // Small green pickle character.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.34, -r * 0.48, r * 0.68, r * 1.02, r * 0.34), body, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.3, r * 0.24, r * 0.16), shade, ink, 0.4);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.14, -r * 0.26, r * 0.09, r * 0.17, 0.2), light, ink, 0.3);
    // Bumpy pickle skin dots.
    if (!icon) {
      for (const [bx, by] of [[-r * 0.24, -r * 0.34], [r * 0.23, -r * 0.38], [r * 0.25, r * 0.22], [-r * 0.24, r * 0.28]] as Array<[number, number]>) {
        ctx.beginPath();
        ctx.arc(bx, by, r * 0.04, 0, TAU);
        ctx.fillStyle = shade;
        ctx.fill();
      }
    }
    eyes(ctx, r, 0, -r * 0.12, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.08, r * 0.08);
      c.quadraticCurveTo(0, r * 0.14, r * 0.08, r * 0.08);
    }, ink, 0.7);
    ctx.restore();
    return;
  }

  // Dink Legend (Secret).
  {
    // Tile 3.2 s: floats 2 px, halo stays 15% alpha, ball orbits 2 px.
    const float = reduced ? 0 : osc(t, 3.2, phase) * r * (2 / 28);
    const orbit = reduced ? 0.6 : (t / 3.2) * TAU + phase;
    ctx.save();
    ctx.translate(0, -float - paddleLift);
    // Small halo ring stays at 15% alpha.
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.strokeStyle = glow;
    ctx.lineWidth = Math.max(1.4, r * 0.065);
    ctx.beginPath();
    ctx.arc(0, -r * 0.22, r * 0.6, 0, TAU);
    ctx.stroke();
    ctx.restore();
    // Short handle.
    fillShape(ctx, r, (c) => rrect(c, -r * 0.11, r * 0.38, r * 0.22, r * 0.38, r * 0.09), shade, ink, 0.95);
    // Golden paddle face.
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.08, r * 0.55, r * 0.61), body, ink, 1.2);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.34, r * 0.25), shade, ink, 0.4);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.1, -r * 0.2, r * 0.29, r * 0.26), light, ink, 0.3);
    // Crown-like top edge.
    ctx.save();
    ctx.translate(0, -r * 0.42);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.38, r * 0.14);
      c.lineTo(-r * 0.44, -r * 0.2);
      c.lineTo(-r * 0.21, -r * 0.02);
      c.lineTo(0, -r * 0.32);
      c.lineTo(r * 0.21, -r * 0.02);
      c.lineTo(r * 0.44, -r * 0.2);
      c.lineTo(r * 0.38, r * 0.14);
      c.closePath();
    }, light, ink, 0.95);
    for (const [gx, gy] of [[-r * 0.36, -r * 0.11], [0, -r * 0.28], [r * 0.36, -r * 0.11]] as Array<[number, number]>) {
      fillShape(ctx, r, (c) => circle(c, gx, gy, r * 0.045), accent, ink, 0.35);
    }
    ctx.restore();
    eyes(ctx, r, 0, -r * 0.1, ink, false, true);
    // Tiny ball orbits 2 px; dropped on the 48 px icon.
    if (!icon) {
      const bx = r * 0.58 + Math.cos(orbit) * r * (2 / 28);
      const by = -r * 0.26 + Math.sin(orbit) * r * (2 / 28);
      fillShape(ctx, r, (c) => circle(c, bx, by, r * 0.13), body, ink, 0.65);
      line(ctx, r, (c) => {
        c.moveTo(bx - r * 0.09, by);
        c.quadraticCurveTo(bx, by - r * 0.06, bx + r * 0.09, by);
      }, accent, 0.65);
    }
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Public entry                                                        */
/* ------------------------------------------------------------------ */

export const WAVE4_CRATE_IDS = ['pickleball'] as const;

export function drawPickleballCharacter(
  ctx: CanvasRenderingContext2D,
  _category: string,
  form: string,
  palette: Palette,
  ink: string,
  radius: number,
  time: number,
  reduced: boolean,
  phase: number,
  options: Wave4DrawOptions = {},
): void {
  const r = Math.max(4, radius);
  const t = reduced ? 0 : time;
  if (!reduced && typeof options.runTime === 'number') {
    ctx.save();
    drawWave4Run(ctx, form, palette, r, options.runTime);
    ctx.restore();
  }
  drawPickleball(ctx, form, palette, ink, r, t, reduced, phase, options.paddleLift ?? 0);
}

/* ------------------------------------------------------------------ */
/* Secret reveal cue (Dink Legend)                                      */
/* ------------------------------------------------------------------ */

export const WAVE4_SECRET_SKIN_IDS: readonly string[] = ['pickleball_dinklegend'];

export function isWave4SecretSkinId(skinId: string): boolean {
  return skinId === 'pickleball_dinklegend';
}

/**
 * Draw one frame of the PICKLEBALL Dink Legend Secret reveal cue around the
 * current origin. `radius` is the tile body radius; `elapsed` is seconds since
 * the reveal started.
 * Normal: tile scales 0.92 -> 1.0 over 0.5 s, paddle lifts 2 px over 0.8 s and
 * returns, one gold ring opens 0 -> 32 px and fades, two lime motes rise 8 px
 * and fade, halo at 15%. Reduce Motion: static tile, no ring or motes.
 */
export function drawPickleballSecretReveal(
  ctx: CanvasRenderingContext2D,
  skinId: string,
  radius: number,
  elapsed: number,
  reduced: boolean,
): void {
  if (!isWave4SecretSkinId(skinId)) return;
  const r = Math.max(8, radius);
  const palette = ['#FFD24A', '#B88600', '#FFF6C2', '#9BE22D', '#FFD24A'];
  const ink = '#2A2008';
  const lime = palette[3];
  const gold = palette[4];
  const k = Math.max(0, Math.min(1, elapsed / 0.5));
  const ease = 1 - (1 - k) * (1 - k);
  const scale = reduced ? 1 : 0.92 + 0.08 * ease;

  ctx.save();
  if (!reduced) {
    // One gold ring grows 0 -> 32 px (1.14 r at the 56 px base) and fades.
    const rk = Math.max(0, Math.min(1, elapsed / 0.9));
    if (rk > 0 && rk < 1) {
      ctx.save();
      ctx.globalAlpha = 0.25 * Math.min(1, (1 - rk) * 2.8);
      ctx.strokeStyle = gold;
      ctx.lineWidth = Math.max(1.8, r * 0.06);
      ctx.beginPath();
      ctx.arc(0, 0, r * (32 / 28) * rk, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    // Two lime ball motes rise 8 px (0.286 r at the 56 px base) and fade.
    if (elapsed <= 1.4) {
      for (let i = 0; i < 2; i++) {
        const mk = (((elapsed / 1.2 + i * 0.5) % 1) + 1) % 1;
        const env = Math.sin(Math.PI * mk);
        dot(ctx, r * (i === 0 ? -0.34 : 0.34), r * 0.3 - r * (8 / 28) * mk, r * 0.08, lime, env * 0.2);
      }
    }
  }

  // Paddle lifts 2 px (0.071 r at the 56 px base) over 0.8 s and returns.
  const liftK = reduced ? 0 : Math.max(0, Math.min(1, elapsed / 0.8));
  const paddleLift = Math.sin(Math.PI * liftK) * r * (2 / 28);
  ctx.save();
  ctx.scale(scale, scale);
  drawPickleballCharacter(ctx, 'pickleball', 'dinklegend', palette, ink, r, 0, true, 0, { paddleLift });
  ctx.restore();
  ctx.restore();
}
