/**
 * CRATE WAVE 3 code-drawn character art (OCEAN, DINOSAUR).
 *
 * Every form is layered Canvas 2D: flat crate colours, ink outline, two dot
 * eyes and calm tile loops (2.4-3.2 s, ease in/out). Run effects stay behind
 * the body, fade over 0.6-1.2 s and use source-over alpha only. No shadowBlur,
 * no flashing, no screen shake, no images. Reduce Motion: still tile and no
 * run effects.
 */

type PathFn = (ctx: CanvasRenderingContext2D) => void;
type Palette = readonly string[];

const TAU = Math.PI * 2;
const WHITE = '#ffffff';
const deg = (d: number): number => (d * Math.PI) / 180;

export interface Wave3DrawOptions {
  /** Run time in seconds. Defined during play; undefined on tiles and icons. */
  runTime?: number;
  /** Crown lift in pixels for the T-Rex King reveal only (0 in play and tiles). */
  crownLift?: number;
}

function rgbOf(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function alpha(hex: string, a: number): string {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(0.25, a)).toFixed(3)})`;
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

function poly(ctx: CanvasRenderingContext2D, pts: readonly (readonly [number, number])[]): void {
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number, points: number, rot = 0): void {
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / points - Math.PI / 4;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, a = 1): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(0.25, a));
  ctx.translate(x, y);
  ctx.beginPath();
  star(ctx, 0, 0, size, size * 0.34, 4);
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

/** Two dot eyes: 4 px at 56 px (r = 28), 10 px apart; smaller icons keep two clear dots. */
function eyes(ctx: CanvasRenderingContext2D, r: number, x1: number, x2: number, y: number, size: number, color: string, blink = false): void {
  // 4 px dot eyes at 56 px (r = 28); small icons keep 3 px dots so the pair still reads.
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
/* Run effects (behind the character, fade 0.6-1.2 s, alpha <= 0.2)    */
/* ------------------------------------------------------------------ */

function runFade(runTime: number, duration: number, offset: number): { k: number; env: number } {
  const k = (((runTime / duration + offset) % 1) + 1) % 1;
  return { k, env: Math.sin(Math.PI * k) };
}

function runBubble(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, color: string, a: number): void {
  ctx.save();
  ctx.globalAlpha = Math.min(0.2, a);
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, TAU);
  ctx.fillStyle = alpha(color, 0.16);
  ctx.fill();
  ctx.lineWidth = Math.max(1, rad * 0.3);
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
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

function drawGenericRun(ctx: CanvasRenderingContext2D, form: string, p: Palette, r: number, runTime: number): void {
  const light = p[2];
  const accent = p[3];
  const sand = p[3];

  switch (form) {
    case 'bubbleray': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.9, i * 0.5 + 0.08);
        runBubble(ctx, -r * (0.2 + 0.5 * k), -r * (0.1 + i * 0.26) + r * 0.12 * k, r * (0.1 - 0.02 * i), light, env * 0.2);
      }
      return;
    }
    case 'coralcrab': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.8, i * 0.5 + 0.1);
        dot(ctx, -r * (0.2 + 0.5 * k), r * (0.32 + i * 0.22) - r * 0.08 * k, r * 0.06, sand, env * 0.2);
      }
      return;
    }
    case 'tidepony': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 1.0, i * 0.5 + 0.05);
        dot(ctx, -r * (0.2 + 0.6 * k), r * (0.25 - 0.7 * k) + i * r * 0.16, r * 0.085, accent, env * 0.2);
      }
      return;
    }
    case 'reefturtle': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 1.0, i * 0.5 + 0.04);
        runRing(ctx, -r * 0.06 - r * 0.16 * k, r * 0.08, r * (0.28 + 0.55 * k), light, env * 0.2, Math.max(1, r * 0.05));
      }
      return;
    }
    case 'lanternfish': {
      const { k, env } = runFade(runTime, 1.1, 0.05);
      dot(ctx, -r * (0.2 + 0.5 * k), r * 0.12 - r * 0.12 * k, r * 0.14, light, env * 0.2);
      return;
    }
    case 'coralguardian': {
      const { k, env } = runFade(runTime, 1.2, 0.05);
      runRing(ctx, 0, r * 0.04, r * (0.28 + 0.52 * k), accent, env * 0.2, Math.max(1.2, r * 0.06));
      return;
    }
    case 'pearlbloom': {
      const { k, env } = runFade(runTime, 1.2, 0.05);
      dot(ctx, -r * 0.12 - r * 0.36 * k, -r * 0.1 - r * 0.36 * k, r * 0.12, light, env * 0.2);
      return;
    }
    case 'stormeel': {
      const { k, env } = runFade(runTime, 0.9, 0.05);
      ctx.save();
      ctx.globalAlpha = Math.min(0.2, env * 0.2);
      ctx.strokeStyle = light;
      ctx.lineWidth = Math.max(1.4, r * 0.075);
      ctx.lineCap = 'round';
      const x0 = -r * 0.18 - r * 0.34 * k;
      ctx.beginPath();
      ctx.moveTo(x0, -r * 0.18);
      ctx.quadraticCurveTo(x0 - r * 0.22, r * 0.04, x0 - r * 0.08, r * 0.26);
      ctx.stroke();
      ctx.restore();
      return;
    }
    case 'icebergtitan': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 1.0, i * 0.5 + 0.08);
        const x = -r * (0.2 + 0.45 * k);
        const y = r * (0.12 + i * 0.26);
        ctx.save();
        ctx.globalAlpha = Math.min(0.2, env * 0.2);
        ctx.fillStyle = light;
        ctx.beginPath();
        poly(ctx, [[x, y - r * 0.09], [x + r * 0.075, y], [x - r * 0.02, y + r * 0.09], [x - r * 0.09, y]]);
        ctx.fill();
        ctx.restore();
      }
      return;
    }
    case 'hatchling': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.8, i * 0.5 + 0.1);
        const x = -r * (0.2 + 0.45 * k);
        const y = r * (0.28 - i * 0.18);
        ctx.save();
        ctx.globalAlpha = Math.min(0.2, env * 0.2);
        ctx.fillStyle = p[2];
        ctx.beginPath();
        poly(ctx, [[x, y], [x + r * 0.09, y + r * 0.045], [x + r * 0.03, y + r * 0.12]]);
        ctx.fill();
        ctx.restore();
      }
      return;
    }
    case 'leafstego':
    case 'mossback': {
      const dur = form === 'mossback' ? 1.0 : 0.9;
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, dur, i * 0.5 + 0.08);
        const x = -r * (0.18 + 0.48 * k);
        const y = r * (0.08 + i * 0.22) - r * 0.2 * k;
        ctx.save();
        ctx.globalAlpha = Math.min(0.2, env * 0.2);
        ctx.fillStyle = light;
        ctx.beginPath();
        ctx.ellipse(x, y, r * 0.095, r * 0.05, -0.5, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      return;
    }
    case 'trihorn': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.8, i * 0.5 + 0.08);
        dot(ctx, -r * (0.2 + 0.45 * k), r * (0.34 + i * 0.2) - r * 0.08 * k, r * (0.085 + 0.03 * k), accent, env * 0.2);
      }
      return;
    }
    case 'swiftclaw': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.6, i * 0.5 + 0.05);
        ctx.save();
        ctx.globalAlpha = Math.min(0.2, env * 0.2);
        ctx.strokeStyle = light;
        ctx.lineWidth = Math.max(1.2, r * 0.055);
        ctx.lineCap = 'round';
        const x = -r * (0.2 + 0.42 * k);
        const y = -r * 0.12 + i * r * 0.26;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - r * 0.2, y + i * r * 0.03);
        ctx.stroke();
        ctx.restore();
      }
      return;
    }
    case 'skypterry': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.9, i * 0.5 + 0.07);
        dot(ctx, -r * (0.2 + 0.45 * k), r * (0.28 + i * 0.2) - r * 0.1 * k, r * (0.12 + 0.04 * k), light, env * 0.2);
      }
      return;
    }
    case 'magmashell': {
      const { k, env } = runFade(runTime, 1.0, 0.05);
      runRing(ctx, 0, r * 0.1, r * (0.26 + 0.52 * k), light, env * 0.2, Math.max(1.1, r * 0.055));
      return;
    }
    case 'sailspino': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 0.9, i * 0.5 + 0.08);
        dot(ctx, -r * (0.2 + 0.42 * k), r * 0.08 - r * 0.16 * k + i * r * 0.18, r * 0.075, accent, env * 0.2);
      }
      return;
    }
    case 'prismhorn': {
      for (let i = 0; i < 2; i++) {
        const { k, env } = runFade(runTime, 1.0, i * 0.5 + 0.08);
        sparkle(ctx, -r * (0.2 + 0.42 * k), r * 0.04 - r * 0.12 * k + i * r * 0.2, r * 0.095, light, env * 0.2);
      }
      return;
    }
    default:
      return;
  }
}

function drawKrakenRun(ctx: CanvasRenderingContext2D, p: Palette, r: number, runTime: number): void {
  const gold = p[3];
  const arm = p[2];
  const k = (((runTime % 3.2) + 3.2) % 3.2) / 3.2;
  const open = 0.9 + 0.1 * Math.sin(Math.PI * k);
  // 3 soft tentacle fans open behind then close.
  ctx.save();
  ctx.globalAlpha = 0.18 * Math.sin(Math.PI * k);
  ctx.strokeStyle = arm;
  ctx.lineWidth = Math.max(1.4, r * 0.08);
  ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    const a = i * 0.55 * open;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.22);
    ctx.quadraticCurveTo(Math.sin(a) * r * 0.45, r * 0.5 * open, Math.sin(a) * r * 0.95 * open, r * 0.82 * open);
    ctx.stroke();
  }
  ctx.restore();
  // 1 gold ring grows from 0 to 32 px (1.14 r) and fades.
  runRing(ctx, 0, 0, r * 1.14 * k, gold, Math.min(0.2, (1 - k) * 0.4), Math.max(1.2, r * 0.06));
  // 2 bubbles rise slowly.
  for (let i = 0; i < 2; i++) {
    const phase = (((runTime / 1.6 + i * 0.5) % 1) + 1) % 1;
    const env = Math.sin(Math.PI * phase);
            runBubble(ctx, (i === 0 ? -1 : 1) * r * 0.4, r * 0.3 - r * 0.75 * phase, r * 0.085, p[2], env * 0.2);
  }
}

function drawTrexRun(ctx: CanvasRenderingContext2D, p: Palette, r: number, runTime: number): void {
  const gold = p[2];
  const cycle = 3.4;
  const k = (((runTime % cycle) + cycle) % cycle) / cycle;
  // 1 amber halo stays at 15% opacity.
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.96, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 2 thin gold wave rings expand one after another over 3.4 s.
  for (let i = 0; i < 2; i++) {
    const phase = (k - i * 0.28 + 1) % 1;
    if (phase <= 0.7) {
      const q = phase / 0.7;
      runRing(ctx, 0, 0, r * (0.5 + 0.48 * q), gold, Math.min(0.2, (1 - q) * 0.4), Math.max(1, r * 0.045));
    }
  }
  // 3 crown sparks rise and fade.
  for (let i = 0; i < 3; i++) {
    const phase = (((k + i / 3) % 1) + 1) % 1;
    const env = Math.sin(Math.PI * phase);
    const x = r * (-0.3 + i * 0.3);
    const y = -r * 0.16 - r * 0.48 * phase;
    sparkle(ctx, x, y, r * 0.095, gold, env * 0.2);
  }
}

/* ------------------------------------------------------------------ */
/* OCEAN                                                               */
/* ------------------------------------------------------------------ */

function drawOcean(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number): void {
  const main = p[0];
  const shade = p[1];
  const light = p[2];
  const accent = p[3];
  const icon = r <= 14;

  if (form === 'bubbleray') {
    const lift = reduced ? 0 : osc(t, 2.6, phase) * deg(4);
    const bubbleRise = reduced ? 0 : osc(t, 2.6, phase) * r * 0.035;
    // Short tail and wings behind the body.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.055, r * 0.4], [r * 0.055, r * 0.4], [0, r * 0.8]]), shade, ink, 0.8);
    ctx.save();
    ctx.translate(-r * 0.36, r * 0.02);
    ctx.rotate(-lift);
    fillShape(ctx, r, (c) => poly(c, [[0, 0], [-r * 0.46, -r * 0.28], [-r * 0.38, 0.05 * r], [-r * 0.42, r * 0.28]]), main, ink, 1);
    ctx.restore();
    ctx.save();
    ctx.translate(r * 0.36, r * 0.02);
    ctx.rotate(lift);
    fillShape(ctx, r, (c) => poly(c, [[0, 0], [r * 0.46, -r * 0.28], [r * 0.38, 0.05 * r], [r * 0.42, r * 0.28]]), main, ink, 1);
    ctx.restore();
    // Flat diamond body with belly highlight.
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.56], [r * 0.5, 0], [0, r * 0.5], [-r * 0.5, 0]]), main, ink, 1.1);
    fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.12], [r * 0.36, 0.06 * r], [0, r * 0.46], [-r * 0.36, 0.06 * r]]), shade, ink, 0.5);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.24, r * 0.15), light, ink, 0.4);
    fillShape(ctx, r, (c) => circle(c, -r * 0.24, r * 0.05, r * 0.06), accent, accent, 0.2);
    fillShape(ctx, r, (c) => circle(c, r * 0.24, r * 0.05, r * 0.06), accent, accent, 0.2);
    eyes(ctx, r, -r * 0.13, r * 0.13, -r * 0.16, r * 0.06, ink);
    if (!icon) {
      // One bubble above.
      ctx.save();
      ctx.globalAlpha = reduced ? 0.2 : 0.2 - 0.05 * ((osc(t, 2.6, phase) + 1) / 2);
      ctx.translate(r * 0.3, -r * 0.62 - bubbleRise);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.12, 0, TAU);
      ctx.fillStyle = alpha(light, 0.2);
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, r * 0.05);
      ctx.strokeStyle = light;
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  if (form === 'coralcrab') {
    const open = reduced ? 0 : osc(t, 2.4, phase) * deg(5);
    const glow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 2.4, phase * 1.3);
    // Claws at lower sides.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * r * 0.6, r * 0.2);
      ctx.rotate(side * (0.35 + open));
      fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.2), light, ink, 1);
      fillShape(ctx, r, (c) => poly(c, [[side * r * 0.02, -r * 0.03], [side * r * 0.25, -r * 0.2], [side * r * 0.12, r * 0.01]]), main, ink, 0.6);
      fillShape(ctx, r, (c) => poly(c, [[side * r * 0.02, r * 0.045], [side * r * 0.25, r * 0.18], [side * r * 0.11, r * 0.02]]), main, ink, 0.6);
      ctx.restore();
    }
    // Stalk eyes on top.
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.22, -r * 0.42);
      c.lineTo(-r * 0.28, -r * 0.72);
      c.moveTo(r * 0.22, -r * 0.42);
      c.lineTo(r * 0.28, -r * 0.72);
    }, ink, 1.1);
    fillShape(ctx, r, (c) => circle(c, -r * 0.28, -r * 0.74, r * 0.11), light, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, r * 0.28, -r * 0.74, r * 0.11), light, ink, 0.8);
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.06, r * 0.66), main, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.56, r * 0.18);
      c.quadraticCurveTo(0, r * 0.5, r * 0.56, r * 0.18);
      c.quadraticCurveTo(0, r * 0.84, -r * 0.56, r * 0.18);
      c.closePath();
    }, shade, ink, 0.5);
    // 3 coral dots (icon drops the 3rd dot).
    const spots: Array<[number, number]> = [[-r * 0.3, -r * 0.18], [r * 0.26, -r * 0.24], [0, -r * 0.42]];
    spots.slice(0, icon ? 2 : 3).forEach(([x, y]) => {
      fillShape(ctx, r, (c) => circle(c, x, y, r * 0.085), accent, ink, 0.5);
      dot(ctx, x, y, r * 0.12, accent, glow);
    });
    eyes(ctx, r, -r * 0.28, r * 0.28, -r * 0.75, r * 0.05, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.12, r * 0.16);
      c.quadraticCurveTo(0, r * 0.26, r * 0.12, r * 0.16);
    }, ink, 0.8);
    return;
  }

  if (form === 'tidepony') {
    const sway = reduced ? 0 : osc(t, 2.8, phase) * deg(4);
    const finLift = reduced ? 0 : osc(t, 2.8, phase) * r * 0.045;
    ctx.save();
    ctx.rotate(sway);
    // Curled tail bottom left.
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.26, r * 0.36);
      c.quadraticCurveTo(-r * 0.6, r * 0.58, -r * 0.46, r * 0.72);
      c.quadraticCurveTo(-r * 0.36, r * 0.82, -r * 0.22, r * 0.7);
    }, shade, 2.2);
    // Round belly.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.02, r * 0.06, r * 0.52, r * 0.58), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.02, r * 0.2, r * 0.3, r * 0.34), shade, ink, 0.5);
    if (!icon) fillShape(ctx, r, (c) => ellipse(c, -r * 0.02, r * 0.2, r * 0.18, r * 0.22), light, ink, 0.4);
    // Long snout top right.
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.05, -r * 0.34);
      c.quadraticCurveTo(r * 0.46, -r * 0.66, r * 0.64, -r * 0.52);
      c.quadraticCurveTo(r * 0.66, -r * 0.38, r * 0.38, -r * 0.2);
      c.closePath();
    }, main, ink, 1);
    // Crown fin on top.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.14, -r * 0.74 + finLift);
      c.lineTo(-r * 0.42, -r * 0.56 + finLift);
      c.lineTo(-r * 0.34, -r * 0.42 + finLift);
      c.lineTo(-r * 0.06, -r * 0.5 + finLift);
      c.lineTo(r * 0.12, -r * 0.64 + finLift);
      c.closePath();
    }, accent, ink, 0.9);
    eyes(ctx, r, -r * 0.08, r * 0.2, -r * 0.36, r * 0.06, ink);
    line(ctx, r, (c) => {
      c.moveTo(r * 0.4, -r * 0.46);
      c.quadraticCurveTo(r * 0.48, -r * 0.42, r * 0.56, -r * 0.46);
    }, ink, 0.7);
    ctx.restore();
    return;
  }

  if (form === 'reefturtle') {
    const paddle = reduced ? 0 : osc(t, 3.0, phase) * deg(4);
    const spotGlow = reduced ? 0.1 : 0.15 + 0.05 * osc(t, 3.0, phase * 1.2);
    // Flippers behind shell (icon keeps the two front flippers).
    const flippers: Array<{ x: number; y: number; rot: number; front: boolean }> = [
      { x: -r * 0.5, y: r * 0.4, rot: 0.6, front: false },
      { x: r * 0.46, y: r * 0.46, rot: -0.5, front: true },
      { x: -r * 0.56, y: -r * 0.08, rot: -0.7, front: true },
      { x: r * 0.4, y: -r * 0.48, rot: 0.4, front: false },
    ];
    for (const f of flippers) {
      if (icon && !f.front) continue;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot + paddle * (f.x < 0 ? -1 : 1));
      fillShape(ctx, r, (c) => ellipse(c, 0, 0, r * 0.3, r * 0.14), accent, ink, 0.9);
      ctx.restore();
    }
    // Round shell with 3 large spots.
    fillShape(ctx, r, (c) => circle(c, 0, 0, r * 0.58), main, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.5, r * 0.18);
      c.quadraticCurveTo(0, r * 0.86, r * 0.5, r * 0.18);
      c.quadraticCurveTo(0, r * 0.5, -r * 0.5, r * 0.18);
      c.closePath();
    }, shade, ink, 0.5);
    const spots: Array<[number, number]> = [[-r * 0.22, -r * 0.2], [r * 0.2, -r * 0.26], [0, r * 0.18]];
    for (const [x, y] of spots) {
      fillShape(ctx, r, (c) => ellipse(c, x, y, r * 0.17, r * 0.13), light, ink, 0.5);
      dot(ctx, x, y, r * 0.22, light, spotGlow);
    }
    // Round head at the right side, drawn over the shell so both eyes read.
    fillShape(ctx, r, (c) => circle(c, r * 0.54, -r * 0.08, r * 0.24), accent, ink, 1);
    eyes(ctx, r, r * 0.44, r * 0.68, -r * 0.12, r * 0.055, ink);
    return;
  }

  if (form === 'lanternfish') {
    const lureSway = reduced ? 0 : osc(t, 2.8, phase) * deg(4);
    const bulbGlow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 2.8, phase * 1.2);
    // Lure stalk and bulb above the body.
    ctx.save();
    ctx.translate(r * 0.1, -r * 0.38);
    ctx.rotate(lureSway);
    line(ctx, r, (c) => {
      c.moveTo(0, 0);
      c.quadraticCurveTo(-r * 0.28, -r * 0.24, -r * 0.1, -r * 0.3);
    }, ink, 1.6);
    line(ctx, r, (c) => {
      c.moveTo(0, 0);
      c.quadraticCurveTo(-r * 0.28, -r * 0.24, -r * 0.1, -r * 0.3);
    }, light, 0.9);
    dot(ctx, -r * 0.1, -r * 0.31, r * 0.19, light, bulbGlow);
    fillShape(ctx, r, (c) => circle(c, -r * 0.1, -r * 0.31, r * 0.12), accent, ink, 0.8);
    ctx.restore();
    // Side fin (icon drops it).
    if (!icon) fillShape(ctx, r, (c) => poly(c, [[-r * 0.3, r * 0.02], [-r * 0.76, r * 0.22], [-r * 0.28, r * 0.32]]), shade, ink, 0.9);
    // Round body.
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.08, r * 0.56), main, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.48, r * 0.2);
      c.quadraticCurveTo(0, r * 0.8, r * 0.48, r * 0.2);
      c.quadraticCurveTo(0, r * 0.52, -r * 0.48, r * 0.2);
      c.closePath();
    }, shade, ink, 0.5);
    fillShape(ctx, r, (c) => circle(c, r * 0.32, r * 0.1, r * 0.06), accent, ink, 0.4);
    eyes(ctx, r, -r * 0.16, r * 0.12, r * 0.02, r * 0.065, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.02, r * 0.26);
      c.quadraticCurveTo(r * 0.08, r * 0.34, r * 0.18, r * 0.26);
    }, ink, 0.7);
    return;
  }

  if (form === 'coralguardian') {
    const sway = reduced ? 0 : osc(t, 3.0, phase) * deg(3);
    const float = reduced ? 0 : osc(t, 3.0, phase + 0.7) * r * 0.045;
    // Branch crown on top.
    ctx.save();
    ctx.translate(0, -r * 0.4);
    ctx.rotate(sway);
    const branches: Array<[number, number, number, number]> = icon
      ? [[0, 0, 0, -r * 0.36]]
      : [
          [0, 0, 0, -r * 0.38],
          [-r * 0.26, 0, -r * 0.4, -r * 0.26],
          [r * 0.26, 0, r * 0.4, -r * 0.26],
        ];
    for (const [x1, y1, x2, y2] of branches) {
      line(ctx, r, (c) => {
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
      }, ink, 2.2);
      line(ctx, r, (c) => {
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
      }, main, 1.5);
      fillShape(ctx, r, (c) => circle(c, x2, y2, r * 0.075), accent, ink, 0.8);
    }
    ctx.restore();
    // Round coral body with face patch.
    fillShape(ctx, r, (c) => circle(c, 0, r * 0.06, r * 0.58), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.02, r * 0.34, r * 0.3), light, ink, 0.5);
    eyes(ctx, r, -r * 0.15, r * 0.15, -r * 0.04, r * 0.06, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.1, r * 0.18);
      c.quadraticCurveTo(0, r * 0.25, r * 0.1, r * 0.18);
    }, ink, 0.7);
    // Shell shield at the lower front.
    ctx.save();
    ctx.translate(0, r * 0.32 + float);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.34, -r * 0.24);
      c.quadraticCurveTo(0, -r * 0.36, r * 0.34, -r * 0.24);
      c.quadraticCurveTo(r * 0.3, r * 0.22, 0, r * 0.34);
      c.quadraticCurveTo(-r * 0.3, r * 0.22, -r * 0.34, -r * 0.24);
      c.closePath();
    }, accent, ink, 1);
    line(ctx, r, (c) => {
      c.moveTo(0, -r * 0.26);
      c.lineTo(0, r * 0.28);
      c.moveTo(-r * 0.24, -r * 0.06);
      c.quadraticCurveTo(0, r * 0.08, r * 0.24, -r * 0.06);
    }, ink, 0.6);
    ctx.restore();
    return;
  }

  if (form === 'pearlbloom') {
    const open = reduced ? 0 : osc(t, 3.0, phase) * deg(6);
    const glow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 3.0, phase * 1.25);
    // Two fan shells at the sides, hinged at the bottom.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(0, r * 0.5);
      ctx.rotate(side * (0.52 + open));
      fillShape(ctx, r, (c) => {
        c.moveTo(0, 0);
        c.quadraticCurveTo(side * r * 0.62, -r * 0.28, side * r * 0.34, -r * 0.92);
        c.quadraticCurveTo(side * r * 0.06, -r * 0.62, 0, -r * 0.28);
        c.closePath();
      }, main, ink, 1.05);
      for (let i = 1; i <= 2; i++) {
        line(ctx, r, (c) => {
          c.moveTo(0, -r * 0.08);
          c.lineTo(side * r * (0.1 + i * 0.08), -r * (0.42 + i * 0.13));
        }, shade, 0.7);
      }
      ctx.restore();
    }
    // Soft body with two dot eyes.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.44, r * 0.4, r * 0.24), main, ink, 0.9);
    eyes(ctx, r, -r * 0.14, r * 0.14, r * 0.44, r * 0.06, ink);
    // Large pearl above center (icon keeps the glow ring off).
    if (!icon) dot(ctx, 0, -r * 0.16, r * 0.34, accent, glow);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.16, r * 0.3), light, ink, 1);
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(-r * 0.08, -r * 0.26, r * 0.07, 0, TAU);
    ctx.fillStyle = WHITE;
    ctx.fill();
    ctx.restore();
    return;
  }

  if (form === 'stormeel') {
    const curl = reduced ? 0 : osc(t, 2.8, phase) * deg(4);
    const finGlow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 2.8, phase * 1.2);
    ctx.save();
    ctx.rotate(curl * 0.6);
    // S-curved eel body: thick ink stroke, then body, then shade line.
    const sPath = (c: CanvasRenderingContext2D): void => {
      c.moveTo(r * 0.08, -r * 0.62);
      c.bezierCurveTo(-r * 0.56, -r * 0.42, r * 0.6, -r * 0.02, 0, r * 0.12);
      c.bezierCurveTo(-r * 0.52, r * 0.24, r * 0.44, r * 0.5, -r * 0.14, r * 0.72);
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    sPath(ctx);
    ctx.lineWidth = r * 0.42;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.beginPath();
    sPath(ctx);
    ctx.lineWidth = r * 0.3;
    ctx.strokeStyle = main;
    ctx.stroke();
    ctx.beginPath();
    sPath(ctx);
    ctx.lineWidth = Math.max(1.4, r * 0.07);
    ctx.strokeStyle = shade;
    ctx.setLineDash([r * 0.14, r * 0.14]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Fin crest along the upper bend.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.12, -r * 0.48);
      c.lineTo(-r * 0.46, -r * 0.7);
      c.lineTo(-r * 0.3, -r * 0.38);
      c.lineTo(-r * 0.5, -r * 0.32);
      c.lineTo(-r * 0.2, -r * 0.26);
      c.closePath();
    }, light, ink, 0.9);
    dot(ctx, -r * 0.32, -r * 0.46, r * 0.36, light, finGlow);
    // Head at the top with two dot eyes.
    fillShape(ctx, r, (c) => ellipse(c, r * 0.08, -r * 0.6, r * 0.24, r * 0.2), main, ink, 1);
    eyes(ctx, r, -r * 0.09, r * 0.17, -r * 0.64, r * 0.06, ink);
    if (!icon) {
      fillShape(ctx, r, (c) => circle(c, -r * 0.48, -r * 0.06, r * 0.075), accent, ink, 0.4);
      fillShape(ctx, r, (c) => circle(c, r * 0.44, r * 0.06, r * 0.075), accent, ink, 0.4);
    }
    ctx.restore();
    return;
  }

  if (form === 'icebergtitan') {
    const float = reduced ? 0 : osc(t, 3.0, phase) * r * 0.02;
    const snowGlow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 3.0, phase * 1.15);
    ctx.save();
    ctx.translate(0, float - r * 0.015);
    // Two wave arms at the sides.
    for (const side of [-1, 1]) {
      const wave = reduced ? 0 : osc(t, 3.0, phase + (side < 0 ? 0 : 0.9)) * r * 0.02;
      ctx.save();
      ctx.translate(side * r * 0.62, r * 0.1 + wave);
      fillShape(ctx, r, (c) => {
        c.moveTo(0, -r * 0.26);
        c.quadraticCurveTo(side * r * 0.22, -r * 0.08, side * r * 0.12, r * 0.14);
        c.quadraticCurveTo(side * r * 0.07, r * 0.32, side * r * 0.24, r * 0.32);
        c.quadraticCurveTo(side * r * 0.02, r * 0.46, -side * r * 0.05, r * 0.12);
        c.closePath();
      }, accent, ink, 1);
      ctx.restore();
    }
    // Chunky iceberg with flat top.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.46, -r * 0.42], [r * 0.46, -r * 0.42], [r * 0.62, r * 0.42], [r * 0.2, r * 0.66], [-r * 0.3, r * 0.62], [-r * 0.62, r * 0.34]]), main, ink, 1.1);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.1, -r * 0.4], [r * 0.46, -r * 0.42], [r * 0.62, r * 0.42], [r * 0.2, r * 0.64], [r * 0.12, r * 0.1]]), shade, ink, 0.5);
    // Snow cap on top.
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.5, -r * 0.38);
      c.quadraticCurveTo(-r * 0.36, -r * 0.72, -r * 0.1, -r * 0.6);
      c.quadraticCurveTo(r * 0.08, -r * 0.76, r * 0.3, -r * 0.62);
      c.quadraticCurveTo(r * 0.48, -r * 0.68, r * 0.52, -r * 0.38);
      c.quadraticCurveTo(0, -r * 0.52, -r * 0.5, -r * 0.38);
      c.closePath();
    }, light, ink, 0.95);
    if (!icon) dot(ctx, 0, -r * 0.46, r * 0.4, light, snowGlow);
    eyes(ctx, r, -r * 0.16, r * 0.16, -r * 0.1, r * 0.065, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.1, r * 0.14);
      c.lineTo(r * 0.1, r * 0.14);
    }, ink, 0.75);
    ctx.restore();
    return;
  }

  // Giant Kraken (secret). Six arms in a fan, large mantle, gold crown.
  {
    const armOpen = reduced ? 0.95 : 0.95 + 0.05 * osc(t, 3.2, phase);
    const crownGlow = reduced ? 0.14 : 0.18 + 0.07 * osc(t, 3.2, phase * 1.2);
    const armAngles = icon ? [-0.9, -0.3, 0.3, 0.9] : [-1.35, -0.82, -0.28, 0.28, 0.82, 1.35];
    for (let i = 0; i < armAngles.length; i++) {
      const a = armAngles[i];
      ctx.save();
      ctx.translate(0, r * 0.16);
      ctx.rotate(a * armOpen);
      // Curled arm: purple body with a coral (light) tip so it reads on purple.
      fillShape(ctx, r, (c) => {
        c.moveTo(-r * 0.13, 0);
        c.quadraticCurveTo(-r * 0.2, r * 0.3, -r * 0.06, r * 0.56);
        c.quadraticCurveTo(r * 0.02, r * 0.42, r * 0.02, r * 0.26);
        c.quadraticCurveTo(r * 0.14, r * 0.34, r * 0.13, r * 0.46);
        c.quadraticCurveTo(r * 0.24, r * 0.24, r * 0.13, 0);
        c.closePath();
      }, i % 2 === 0 ? main : shade, ink, 0.95);
      ctx.beginPath();
      ctx.arc(-r * 0.03, r * 0.56, r * 0.075, 0, TAU);
      ctx.fillStyle = light;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.3, r * 0.06);
      ctx.stroke();
      ctx.restore();
    }
    // Large round mantle.
    fillShape(ctx, r, (c) => ellipse(c, 0, -r * 0.12, r * 0.6, r * 0.52), main, ink, 1.15);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.52, r * 0.04);
      c.quadraticCurveTo(0, r * 0.36, r * 0.52, r * 0.04);
      c.quadraticCurveTo(0, r * 0.04, -r * 0.52, r * 0.04);
      c.closePath();
    }, shade, ink, 0.5);
    // Gold crown on top with soft glow.
    dot(ctx, 0, -r * 0.62, r * 0.3, accent, crownGlow);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.28, -r * 0.46);
      c.lineTo(-r * 0.32, -r * 0.7);
      c.lineTo(-r * 0.14, -r * 0.58);
      c.lineTo(0, -r * 0.78);
      c.lineTo(r * 0.14, -r * 0.58);
      c.lineTo(r * 0.32, -r * 0.7);
      c.lineTo(r * 0.28, -r * 0.46);
      c.closePath();
    }, accent, ink, 0.9);
    // Two large dot eyes.
    eyes(ctx, r, -r * 0.22, r * 0.22, -r * 0.16, r * 0.1, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.14, r * 0.08);
      c.quadraticCurveTo(0, r * 0.18, r * 0.14, r * 0.08);
    }, ink, 0.8);
    // 2 bubbles rise slowly in the tile (icon drops them).
    if (!icon) {
      for (let i = 0; i < 2; i++) {
        const rise = reduced ? 0 : (((t / 3.2 + i * 0.5) % 1) + 1) % 1;
        const env = reduced ? 0.2 : Math.sin(Math.PI * rise) * 0.2;
        runBubble(ctx, (i === 0 ? -1 : 1) * r * 0.62, r * 0.3 - r * 0.6 * rise, r * 0.08, light, env);
      }
    }
    return;
  }
}

/* ------------------------------------------------------------------ */
/* DINOSAUR                                                            */
/* ------------------------------------------------------------------ */

function drawDinosaur(ctx: CanvasRenderingContext2D, form: string, p: Palette, ink: string, r: number, t: number, reduced: boolean, phase: number, crownLift: number): void {
  const main = p[0];
  const shade = p[1];
  const light = p[2];
  const accent = p[3];
  const icon = r <= 14;

  if (form === 'hatchling') {
    const rock = reduced ? 0 : osc(t, 2.4, phase) * deg(3);
    const blink = !reduced && t % 4 < 0.13;
    // Round baby head above the shell.
    ctx.save();
    ctx.translate(0, -r * 0.14);
    ctx.rotate(rock * 0.5);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.26, r * 0.46), main, ink, 1.1);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.4, 0.02 * r);
      c.quadraticCurveTo(0, r * 0.34, r * 0.4, 0.02 * r);
      c.closePath();
    }, shade, ink, 0.5);
    if (!icon) fillShape(ctx, r, (c) => circle(c, -r * 0.26, r * 0.06, r * 0.07), accent, accent, 0.2);
    eyes(ctx, r, -r * 0.18, r * 0.18, -r * 0.32, r * 0.07, ink, blink);
    // One small tooth.
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.07, -r * 0.02], [r * 0.07, -r * 0.02], [0, r * 0.12]]), light, ink, 0.5);
    if (!icon) {
      fillShape(ctx, r, (c) => ellipse(c, -r * 0.5, r * 0.02, r * 0.14, r * 0.09, -0.4), main, ink, 0.8);
      fillShape(ctx, r, (c) => ellipse(c, r * 0.5, r * 0.02, r * 0.14, r * 0.09, 0.4), main, ink, 0.8);
    }
    ctx.restore();
    // Cracked egg shell lower half with zigzag rim.
    ctx.save();
    ctx.translate(0, r * 0.28);
    ctx.rotate(rock);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.56, -r * 0.16);
      c.lineTo(-r * 0.38, -r * 0.06);
      c.lineTo(-r * 0.2, -r * 0.18);
      c.lineTo(0, -r * 0.05);
      c.lineTo(r * 0.2, -r * 0.18);
      c.lineTo(r * 0.38, -r * 0.06);
      c.lineTo(r * 0.56, -r * 0.16);
      c.quadraticCurveTo(r * 0.56, r * 0.46, r * 0.2, r * 0.5);
      c.lineTo(-r * 0.2, r * 0.5);
      c.quadraticCurveTo(-r * 0.56, r * 0.46, -r * 0.56, -r * 0.16);
      c.closePath();
    }, light, ink, 1.05);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.24, r * 0.12);
      c.lineTo(-r * 0.12, r * 0.26);
      c.lineTo(r * 0.04, r * 0.12);
    }, ink, 0.6);
    ctx.restore();
    return;
  }

  if (form === 'leafstego') {
    const sway = reduced ? 0 : osc(t, 2.8, phase) * deg(4);
    const bob = reduced ? 0 : osc(t, 2.8, phase * 2) * r * 0.02;
    ctx.save();
    ctx.translate(0, bob);
    // Short tail lower right.
    fillShape(ctx, r, (c) => poly(c, [[r * 0.4, r * 0.16], [r * 0.8, r * 0.32], [r * 0.36, r * 0.4]]), main, ink, 1);
    // 3 leaf plates on the top arc.
    for (let i = 0; i < 3; i++) {
      const a = -1.05 + i * 0.52;
      ctx.save();
      ctx.translate(Math.sin(a) * r * 0.44, -r * 0.46 * Math.cos(a * 0.7) - r * 0.06);
      ctx.rotate(a + sway);
      fillShape(ctx, r, (c) => {
        c.moveTo(0, r * 0.1);
        c.quadraticCurveTo(-r * 0.17, -r * 0.13, 0, -r * 0.32);
        c.quadraticCurveTo(r * 0.17, -r * 0.13, 0, r * 0.1);
        c.closePath();
      }, light, ink, 0.9);
      ctx.restore();
    }
    // Round body.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.04, r * 0.1, r * 0.58, r * 0.46), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.04, r * 0.24, r * 0.36, r * 0.2), shade, ink, 0.4);
    if (!icon) fillShape(ctx, r, (c) => circle(c, r * 0.28, r * 0.16, r * 0.09), accent, ink, 0.5);
    eyes(ctx, r, -r * 0.24, r * 0.08, r * 0.02, r * 0.065, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.16, r * 0.2);
      c.quadraticCurveTo(-r * 0.06, r * 0.26, r * 0.04, r * 0.2);
    }, ink, 0.7);
    ctx.restore();
    return;
  }

  if (form === 'trihorn') {
    const frill = reduced ? 0 : osc(t, 2.6, phase) * deg(4);
    const hornLift = reduced ? 0 : osc(t, 2.6, phase + 0.5) * r * 0.02;
    // Frill fan behind the head.
    ctx.save();
    ctx.translate(0, -r * 0.32);
    ctx.rotate(frill);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.6, r * 0.28);
      c.quadraticCurveTo(-r * 0.7, -r * 0.34, -r * 0.3, -r * 0.44);
      c.quadraticCurveTo(0, -r * 0.56, r * 0.3, -r * 0.44);
      c.quadraticCurveTo(r * 0.7, -r * 0.34, r * 0.6, r * 0.28);
      c.closePath();
    }, light, ink, 1.05);
    for (let i = -1; i <= 1; i++) {
      line(ctx, r, (c) => {
        c.moveTo(i * r * 0.34, -r * 0.44);
        c.lineTo(i * r * 0.2, -r * 0.06);
      }, shade, 0.7);
    }
    ctx.restore();
    // Round head.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.1, r * 0.56, r * 0.48), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.28, r * 0.36, r * 0.2), shade, ink, 0.4);
    // 2 brow horns and 1 nose horn.
    ctx.save();
    ctx.translate(0, -hornLift);
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.34, -r * 0.26], [-r * 0.44, -r * 0.64], [-r * 0.16, -r * 0.4]]), light, ink, 0.9);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.34, -r * 0.26], [r * 0.44, -r * 0.64], [r * 0.16, -r * 0.4]]), light, ink, 0.9);
    ctx.restore();
    fillShape(ctx, r, (c) => poly(c, [[-r * 0.08, r * 0.18], [r * 0.08, r * 0.18], [0, r * 0.42]]), light, ink, 0.8);
    if (!icon) fillShape(ctx, r, (c) => circle(c, -r * 0.36, r * 0.26, r * 0.07), accent, ink, 0.4);
    eyes(ctx, r, -r * 0.2, r * 0.2, 0.04 * r, r * 0.07, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.12, r * 0.28);
      c.quadraticCurveTo(0, r * 0.34, r * 0.12, r * 0.28);
    }, ink, 0.7);
    return;
  }

  if (form === 'swiftclaw') {
    const crestSway = reduced ? 0 : osc(t, 2.6, phase) * deg(5);
    const tailCurl = reduced ? 0 : osc(t, 2.6, phase + 0.8) * deg(4);
    // Short tail lower left.
    ctx.save();
    ctx.translate(-r * 0.34, r * 0.22);
    ctx.rotate(tailCurl);
    fillShape(ctx, r, (c) => {
      c.moveTo(0, -r * 0.12);
      c.quadraticCurveTo(-r * 0.3, -r * 0.02, -r * 0.38, r * 0.28);
      c.quadraticCurveTo(-r * 0.22, r * 0.08, r * 0.02, r * 0.14);
      c.closePath();
    }, main, ink, 1);
    ctx.restore();
    // Raised sickle claw at the right (coral, so it contrasts with the lime crest).
    line(ctx, r, (c) => {
      c.moveTo(r * 0.38, r * 0.2);
      c.quadraticCurveTo(r * 0.72, r * 0.14, r * 0.76, -r * 0.14);
    }, ink, 2.2);
    line(ctx, r, (c) => {
      c.moveTo(r * 0.38, r * 0.2);
      c.quadraticCurveTo(r * 0.72, r * 0.14, r * 0.76, -r * 0.14);
    }, light, 1.4);
    // Slim round torso.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.06, r * 0.14, r * 0.46, r * 0.56), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.02, r * 0.3, r * 0.28, r * 0.28), shade, ink, 0.4);
    // Head top right.
    fillShape(ctx, r, (c) => ellipse(c, r * 0.26, -r * 0.36, r * 0.34, r * 0.28, 0.15), main, ink, 1.05);
    fillShape(ctx, r, (c) => poly(c, [[r * 0.46, -r * 0.32], [r * 0.78, -r * 0.24], [r * 0.46, -r * 0.14]]), main, ink, 0.9);
    // 2-feather crest (icon drops one).
    ctx.save();
    ctx.translate(r * 0.2, -r * 0.5);
    ctx.rotate(crestSway);
    const feathers: Array<[number, number]> = icon ? [[-r * 0.1, -r * 0.26]] : [[-r * 0.14, -r * 0.27], [r * 0.1, -r * 0.32]];
    for (const [fx, fy] of feathers) {
      fillShape(ctx, r, (c) => {
        c.moveTo(0, 0);
        c.quadraticCurveTo(fx * 0.6, fy * 0.6, fx, fy);
        c.quadraticCurveTo(fx * 0.2 + r * 0.12, fy * 0.4, 0, 0);
        c.closePath();
      }, accent, ink, 0.85);
    }
    ctx.restore();
    eyes(ctx, r, r * 0.18, r * 0.42, -r * 0.4, r * 0.055, ink);
    line(ctx, r, (c) => {
      c.moveTo(r * 0.44, -r * 0.24);
      c.lineTo(r * 0.62, -r * 0.22);
    }, ink, 0.65);
    return;
  }

  if (form === 'skypterry') {
    const flap = reduced ? 0 : osc(t, 2.8, phase) * deg(5);
    const lift = reduced ? 0 : osc(t, 2.8, phase + 0.4) * r * 0.04;
    ctx.save();
    ctx.translate(0, lift);
    // Two wide triangle wings.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * r * 0.3, -r * 0.02);
      ctx.rotate(side * flap);
      fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.12], [side * r * 0.52, -r * 0.3], [side * r * 0.5, r * 0.16], [side * r * 0.12, r * 0.1]]), main, ink, 1.05);
      fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.12], [side * r * 0.52, -r * 0.3], [side * r * 0.44, -r * 0.08]]), accent, ink, 0.5);
      ctx.restore();
    }
    // Round body.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.4, r * 0.44), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.28, r * 0.24, r * 0.2), shade, ink, 0.4);
    // Long beak at the right.
    fillShape(ctx, r, (c) => poly(c, [[r * 0.32, -r * 0.06], [r * 0.82, r * 0.04], [r * 0.32, r * 0.2]]), light, ink, 1);
    line(ctx, r, (c) => {
      c.moveTo(r * 0.4, r * 0.07);
      c.lineTo(r * 0.72, r * 0.05);
    }, ink, 0.6);
    if (!icon) fillShape(ctx, r, (c) => poly(c, [[-r * 0.04, -r * 0.42], [-r * 0.34, -r * 0.6], [-r * 0.14, -r * 0.24]]), shade, ink, 0.9);
    eyes(ctx, r, r * 0.02, r * 0.24, -r * 0.12, r * 0.06, ink);
    ctx.restore();
    return;
  }

  if (form === 'mossback') {
    const neckSway = reduced ? 0 : osc(t, 3.0, phase) * deg(3);
    const treeSway = reduced ? 0 : osc(t, 3.0, phase + 0.9) * deg(4);
    // Long neck rising left with head and dot eyes.
    ctx.save();
    ctx.translate(-r * 0.32, r * 0.16);
    ctx.rotate(neckSway);
    line(ctx, r, (c) => {
      c.moveTo(0, 0);
      c.quadraticCurveTo(-r * 0.16, -r * 0.4, -r * 0.06, -r * 0.62);
    }, ink, 2.6);
    line(ctx, r, (c) => {
      c.moveTo(0, 0);
      c.quadraticCurveTo(-r * 0.16, -r * 0.4, -r * 0.06, -r * 0.62);
    }, main, 1.8);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.06, -r * 0.63, r * 0.25, r * 0.18), main, ink, 1);
    eyes(ctx, r, -r * 0.21, r * 0.09, -r * 0.66, r * 0.065, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.12, -r * 0.57);
      c.quadraticCurveTo(-r * 0.06, -r * 0.53, r * 0.0, -r * 0.57);
    }, ink, 0.55);
    ctx.restore();
    // Round body.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.22, r * 0.56, r * 0.42), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.36, r * 0.34, r * 0.18), shade, ink, 0.4);
    // Tiny tree on the back.
    ctx.save();
    ctx.translate(r * 0.26, -r * 0.08);
    ctx.rotate(treeSway);
    line(ctx, r, (c) => {
      c.moveTo(0, r * 0.16);
      c.lineTo(0, -r * 0.2);
    }, ink, 2.2);
    line(ctx, r, (c) => {
      c.moveTo(0, r * 0.16);
      c.lineTo(0, -r * 0.2);
    }, shade, 1.4);
    fillShape(ctx, r, (c) => circle(c, 0, -r * 0.32, r * 0.24), light, ink, 0.95);
    ctx.restore();
    // 3 moss dots (icon drops two).
    const moss: Array<[number, number]> = [[-r * 0.24, r * 0.2], [r * 0.12, r * 0.28], [r * 0.36, r * 0.16]];
    moss.slice(0, icon ? 1 : 3).forEach(([x, y]) => {
      fillShape(ctx, r, (c) => circle(c, x, y, r * 0.07), accent, ink, 0.45);
    });
    return;
  }

  if (form === 'magmashell') {
    const tailSway = reduced ? 0 : osc(t, 2.8, phase) * deg(4);
    const plateGlow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 2.8, phase * 1.15);
    // Club tail lower right.
    ctx.save();
    ctx.translate(r * 0.36, r * 0.26);
    ctx.rotate(tailSway);
    line(ctx, r, (c) => {
      c.moveTo(0, 0);
      c.lineTo(r * 0.26, r * 0.06);
    }, ink, 2.4);
    line(ctx, r, (c) => {
      c.moveTo(0, 0);
      c.lineTo(r * 0.26, r * 0.06);
    }, shade, 1.5);
    fillShape(ctx, r, (c) => circle(c, r * 0.3, r * 0.06, r * 0.16), main, ink, 1);
    ctx.restore();
    // Low round armored body.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.04, r * 0.18, r * 0.62, r * 0.44), main, ink, 1.15);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.04, r * 0.3, r * 0.4, r * 0.2), shade, ink, 0.45);
    // 3 back plates (icon keeps 2).
    const plates: Array<[number, number, number]> = icon
      ? [[-r * 0.18, -r * 0.26, r * 0.26], [r * 0.24, -r * 0.24, r * 0.24]]
      : [[-r * 0.38, -r * 0.2, r * 0.24], [0, -r * 0.34, r * 0.28], [r * 0.38, -r * 0.2, r * 0.24]];
    for (const [px, py, rad] of plates) {
      fillShape(ctx, r, (c) => poly(c, [[px - rad, py + rad * 0.4], [px, py - rad], [px + rad, py + rad * 0.4]]), light, ink, 0.95);
      dot(ctx, px, py, rad * 1.25, accent, plateGlow);
    }
    eyes(ctx, r, -r * 0.3, r * 0.14, r * 0.14, r * 0.06, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.2, r * 0.32);
      c.quadraticCurveTo(-r * 0.08, r * 0.38, r * 0.04, r * 0.32);
    }, ink, 0.7);
    return;
  }

  if (form === 'sailspino') {
    const sailSway = reduced ? 0 : osc(t, 3.0, phase) * deg(4);
    const dotsGlow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 3.0, phase * 1.2);
    // Tall fan sail on the back.
    ctx.save();
    ctx.translate(-r * 0.02, r * 0.1);
    ctx.rotate(sailSway);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.44, -r * 0.1);
      c.quadraticCurveTo(-r * 0.46, -r * 0.86, 0, -r * 0.86);
      c.quadraticCurveTo(r * 0.46, -r * 0.86, r * 0.42, -r * 0.1);
      c.closePath();
    }, light, ink, 1.05);
    for (let i = -1; i <= 1; i++) {
      line(ctx, r, (c) => {
        c.moveTo(i * r * 0.14, -r * 0.14);
        c.lineTo(i * r * 0.12, -r * 0.74);
      }, shade, 0.7);
    }
    if (!icon) {
      for (const [dx, dy] of [[-0.2, -0.52], [0.06, -0.62], [0.24, -0.36]] as Array<[number, number]>) {
        fillShape(ctx, r, (c) => circle(c, r * dx, r * dy, r * 0.06), accent, ink, 0.4);
        dot(ctx, r * dx, r * dy, r * 0.11, accent, dotsGlow);
      }
    }
    ctx.restore();
    // Round body.
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.06, r * 0.22, r * 0.56, r * 0.4), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, -r * 0.04, r * 0.34, r * 0.32, r * 0.18), shade, ink, 0.4);
    // Long snout at the right.
    fillShape(ctx, r, (c) => {
      c.moveTo(r * 0.34, 0.02 * r);
      c.lineTo(r * 0.82, r * 0.14);
      c.lineTo(r * 0.8, r * 0.32);
      c.lineTo(r * 0.32, r * 0.34);
      c.closePath();
    }, main, ink, 1);
    line(ctx, r, (c) => {
      c.moveTo(r * 0.46, r * 0.22);
      c.lineTo(r * 0.74, r * 0.22);
    }, ink, 0.65);
    eyes(ctx, r, r * 0.16, r * 0.42, r * 0.06, r * 0.055, ink);
    return;
  }

  if (form === 'prismhorn') {
    const frill = reduced ? 0 : osc(t, 3.0, phase) * deg(4);
    const crystalGlow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 3.0, phase * 1.2);
    // Wide frill edge behind the head.
    ctx.save();
    ctx.translate(0, -r * 0.1);
    ctx.rotate(frill);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.64, r * 0.18);
      c.quadraticCurveTo(-r * 0.72, -r * 0.4, -r * 0.26, -r * 0.46);
      c.quadraticCurveTo(0, -r * 0.52, r * 0.26, -r * 0.46);
      c.quadraticCurveTo(r * 0.72, -r * 0.4, r * 0.64, r * 0.18);
      c.closePath();
    }, main, ink, 1.05);
    if (!icon) {
      line(ctx, r, (c) => {
        c.moveTo(-r * 0.44, -r * 0.24);
        c.quadraticCurveTo(0, -r * 0.4, r * 0.44, -r * 0.24);
      }, shade, 0.9);
    }
    ctx.restore();
    // Round head.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.12, r * 0.54, r * 0.46), main, ink, 1.1);
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.28, r * 0.34, r * 0.18), shade, ink, 0.4);
    // 3 crystal horns on top.
    const horns: Array<[number, number, number]> = [[-r * 0.34, -r * 0.36, -0.28], [0, -r * 0.46, 0], [r * 0.34, -r * 0.36, 0.28]];
    for (const [hx, hy, rot] of horns) {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(rot);
      dot(ctx, 0, -r * 0.16, r * 0.24, accent, crystalGlow);
      fillShape(ctx, r, (c) => poly(c, [[0, -r * 0.42], [r * 0.13, -r * 0.1], [0, r * 0.08], [-r * 0.13, -r * 0.1]]), light, ink, 0.9);
      ctx.restore();
    }
    eyes(ctx, r, -r * 0.2, r * 0.2, r * 0.04, r * 0.07, ink);
    line(ctx, r, (c) => {
      c.moveTo(-r * 0.1, r * 0.28);
      c.quadraticCurveTo(0, r * 0.34, r * 0.1, r * 0.28);
    }, ink, 0.7);
    return;
  }

  // T-Rex King (secret). Bold head, gold 3-point crown, tooth band, tiny arms.
  {
    const crownGlow = reduced ? 0.15 : 0.2 + 0.05 * osc(t, 3.2, phase);
    const lift = crownLift;
    // 2 tiny arms at the lower sides (icon drops them).
    if (!icon) {
      fillShape(ctx, r, (c) => rrect(c, -r * 0.6, r * 0.3, r * 0.22, r * 0.15, r * 0.07), main, ink, 0.85);
      fillShape(ctx, r, (c) => rrect(c, r * 0.38, r * 0.3, r * 0.22, r * 0.15, r * 0.07), main, ink, 0.85);
    }
    // Bold round head.
    fillShape(ctx, r, (c) => ellipse(c, 0, r * 0.06, r * 0.68, r * 0.62), main, ink, 1.15);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.58, r * 0.2);
      c.quadraticCurveTo(0, r * 0.82, r * 0.58, r * 0.2);
      c.quadraticCurveTo(0, r * 0.46, -r * 0.58, r * 0.2);
      c.closePath();
    }, shade, ink, 0.5);
    // Big tooth band along the bottom (cream accent, separate from the gold crown).
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.42, r * 0.32);
      c.quadraticCurveTo(0, r * 0.52, r * 0.42, r * 0.32);
      c.quadraticCurveTo(0, r * 0.74, -r * 0.42, r * 0.32);
      c.closePath();
    }, accent, ink, 0.85);
    const teeth = [-0.28, -0.1, 0.08, 0.26];
    fillShape(ctx, r, (c) => {
      teeth.forEach((tx, i) => {
        const x = r * tx;
        const y = r * (0.4 + (i === 1 || i === 2 ? 0.05 : 0));
        i === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
        c.lineTo(x + r * 0.06, y + r * 0.17);
        c.lineTo(x + r * 0.12, y);
      });
      c.closePath();
    }, accent, ink, 0.65);
    // Gold 3-point crown on top.
    ctx.save();
    ctx.translate(0, -lift);
    dot(ctx, 0, -r * 0.62, r * 0.3, light, crownGlow);
    fillShape(ctx, r, (c) => {
      c.moveTo(-r * 0.34, -r * 0.44);
      c.lineTo(-r * 0.4, -r * 0.78);
      c.lineTo(-r * 0.18, -r * 0.62);
      c.lineTo(0, -r * 0.86);
      c.lineTo(r * 0.18, -r * 0.62);
      c.lineTo(r * 0.4, -r * 0.78);
      c.lineTo(r * 0.34, -r * 0.44);
      c.closePath();
    }, light, ink, 0.95);
    for (const gx of [-0.32, 0, 0.32]) {
      fillShape(ctx, r, (c) => circle(c, r * gx, -r * (gx === 0 ? 0.82 : 0.74), r * 0.05), accent, ink, 0.45);
    }
    ctx.restore();
    // Two dot eyes.
    eyes(ctx, r, -r * 0.24, r * 0.24, -r * 0.08, r * 0.085, ink);
    // 2 gold sparks rise slowly in the tile.
    if (!icon) {
      for (let i = 0; i < 2; i++) {
        const rise = reduced ? 0.5 : (((t / 3.2 + i * 0.5) % 1) + 1) % 1;
        const env = reduced ? 0.15 : Math.sin(Math.PI * rise) * 0.2;
        sparkle(ctx, r * (i === 0 ? -0.36 : 0.36), -r * 0.28 - r * 0.32 * rise, r * 0.1, light, env);
      }
    }
    return;
  }
}

/* ------------------------------------------------------------------ */
/* Public entry                                                        */
/* ------------------------------------------------------------------ */

export const WAVE3_CRATE_IDS = ['ocean', 'dinosaur'] as const;

export function drawWave3Character(
  ctx: CanvasRenderingContext2D,
  category: string,
  form: string,
  palette: Palette,
  ink: string,
  radius: number,
  time: number,
  reduced: boolean,
  phase: number,
  options: Wave3DrawOptions = {},
): void {
  const r = Math.max(4, radius);
  const t = reduced ? 0 : time;
  if (!reduced && typeof options.runTime === 'number') {
    ctx.save();
    if (form === 'kraken') drawKrakenRun(ctx, palette, r, options.runTime);
    else if (form === 'trexking') drawTrexRun(ctx, palette, r, options.runTime);
    else drawGenericRun(ctx, form, palette, r, options.runTime);
    ctx.restore();
  }
  if (category === 'ocean') drawOcean(ctx, form, palette, ink, r, t, reduced, phase);
  else drawDinosaur(ctx, form, palette, ink, r, t, reduced, phase, options.crownLift ?? 0);
}

/* ------------------------------------------------------------------ */
/* Secret reveal cues (Kraken + T-Rex King)                            */
/* ------------------------------------------------------------------ */

export const WAVE3_SECRET_SKIN_IDS: readonly string[] = ['ocean_kraken', 'dino_trexking'];

export function isWave3SecretSkinId(skinId: string): boolean {
  return skinId === 'ocean_kraken' || skinId === 'dino_trexking';
}

function revealSkin(skinId: string): { category: string; form: string; palette: Palette; ink: string } {
  if (skinId === 'ocean_kraken') {
    return { category: 'ocean', form: 'kraken', palette: ['#B24BFF', '#6F2AB8', '#FF9E8A', '#FFD24A'], ink: '#1D0F33' };
  }
  return { category: 'dinosaur', form: 'trexking', palette: ['#FF6B4A', '#C8392E', '#FFD24A', '#FFF1D6'], ink: '#2A1412' };
}

/**
 * Draw one frame of the OCEAN Kraken or DINOSAUR T-Rex King Secret reveal cue
 * around the current origin. `radius` is the tile body radius; `elapsed` is
 * seconds since the reveal started.
 * Reduce Motion: static tile and a steady 15% halo only (text fade is in CSS/JS).
 */
export function drawWave3SecretReveal(
  ctx: CanvasRenderingContext2D,
  skinId: string,
  radius: number,
  elapsed: number,
  reduced: boolean,
): void {
  if (!isWave3SecretSkinId(skinId)) return;
  const r = Math.max(8, radius);
  const { category, form, palette, ink } = revealSkin(skinId);
  const p = palette;
  const k = Math.max(0, Math.min(1, elapsed / 0.5));
  const ease = 1 - (1 - k) * (1 - k);
  const scale = reduced ? 1 : 0.92 + 0.08 * ease;
  const phase = 0;

  ctx.save();
  if (skinId === 'ocean_kraken') {
    // 1 violet halo stays at 15% opacity.
    if (!reduced) {
      ctx.save();
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = p[0];
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // Thin gold ring opens 0 -> 32 px (1.14 r) and fades (not under Reduce Motion).
    if (!reduced) {
      const rk = Math.max(0, Math.min(1, elapsed / 0.9));
      if (rk > 0 && rk < 1) {
        ctx.save();
        ctx.globalAlpha = 0.25 * Math.min(1, (1 - rk) * 2.8);
        ctx.strokeStyle = p[3];
        ctx.lineWidth = Math.max(2, r * 0.07);
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.7 + 0.44 * rk), 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      // 2 violet bubbles rise slowly, alpha 20% or less.
      for (let i = 0; i < 2; i++) {
        const bk = (((elapsed / 1.2 + i * 0.35) % 1) + 1) % 1;
        if (elapsed > 1.4) break;
        const env = Math.sin(Math.PI * bk);
        ctx.save();
        ctx.globalAlpha = Math.min(0.2, env * 0.2);
        ctx.strokeStyle = p[0];
        ctx.fillStyle = alpha(p[0], 0.14);
        ctx.lineWidth = Math.max(1.2, r * 0.04);
        ctx.beginPath();
        ctx.arc((i === 0 ? -1 : 1) * r * 0.7, r * 0.4 - r * 0.9 * bk, r * 0.1, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    if (reduced) {
      ctx.save();
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = p[0];
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.scale(scale, scale);
    drawWave3Character(ctx, category, form, palette, ink, r, 0, true, phase, {});
    ctx.restore();
    return;
  }

  // T-Rex King reveal.
  if (!reduced) {
    const halo = 0.15;
    ctx.save();
    ctx.globalAlpha = halo;
    ctx.fillStyle = p[2];
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.4, 0, TAU);
    ctx.fill();
    ctx.restore();
    // 2 thin gold rings expand one after another behind the tile.
    for (let i = 0; i < 2; i++) {
      const local = elapsed - i * 0.22;
      const rk = Math.max(0, Math.min(1, local / 0.9));
      if (rk > 0 && rk < 1) {
        ctx.save();
        ctx.globalAlpha = 0.25 * Math.min(1, (1 - rk) * 2.8);
        ctx.strokeStyle = p[2];
        ctx.lineWidth = Math.max(1.8, r * 0.06);
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.6 + 0.56 * rk), 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }
    // 2 crown sparks rise.
    if (elapsed <= 1.4) {
      for (let i = 0; i < 2; i++) {
        const sk = (((elapsed / 1.1 + i * 0.4) % 1) + 1) % 1;
        sparkle(ctx, r * (i === 0 ? -0.36 : 0.36), -r * 0.5 - r * 0.75 * sk, r * 0.12, p[2], Math.sin(Math.PI * sk) * 0.2);
      }
    }
  } else {
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = p[2];
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // Crown lifts 3 px (0.107 r at 56 px) and returns over 0.8 s.
  const liftK = reduced ? 0 : Math.max(0, Math.min(1, elapsed / 0.8));
  const crownLift = Math.sin(Math.PI * liftK) * r * 0.107;
  ctx.save();
  ctx.scale(scale, scale);
  drawWave3Character(ctx, category, form, palette, ink, r, 0, true, phase, { crownLift });
  ctx.restore();
}
