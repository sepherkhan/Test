/**
 * Canvas 2D renderer. Draws the animated backdrop, hazards, pickups, the player orb,
 * particles and floating text. Sprites are pre-rendered and cached for speed on iPad.
 */

import { PLAYER, SHIELD, WORLD_HEIGHT } from './config';
import { clamp, rand, TAU } from './math';
import type { GameEngine } from './engine';
import type { Obstacle, ObstacleKind, PickupKind, PlayerView } from './types';

export type RenderMode = 'menu' | 'playing' | 'paused' | 'gameover';

const FONT =
  '"Avenir Next", "Avenir", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/** Sprite resolution in pixels per world unit. */
const PX = 2;
const OBSTACLE_PAD = 22;
const PICKUP_PAD = 26;
const PICKUP_SPRITE_R = 27;

interface Star {
  x: number;
  y: number;
  z: number;
  size: number;
  phase: number;
  twinkle: number;
  alpha: number;
  fill: string;
}

interface GhostDef {
  fx: number;
  speed: number;
  w: number;
  h: number;
  kind: ObstacleKind;
  phase: number;
  sway: number;
}

const GHOSTS: GhostDef[] = [
  { fx: 0.16, speed: 46, w: 74, h: 46, kind: 'block', phase: 0.05, sway: 10 },
  { fx: 0.84, speed: 40, w: 58, h: 52, kind: 'block', phase: 0.38, sway: -14 },
  { fx: 0.66, speed: 56, w: 132, h: 40, kind: 'slab', phase: 0.66, sway: 0 },
  { fx: 0.3, speed: 34, w: 48, h: 104, kind: 'pillar', phase: 0.86, sway: 6 },
  { fx: 0.93, speed: 50, w: 64, h: 38, kind: 'drifter', phase: 0.2, sway: 18 },
];

const STAR_COLORS = ['214,228,255', '168,231,255', '204,190,255', '255,255,255', '148,197,255'];

export class Renderer {
  worldW = 750;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private scale = 1;
  private sprites = new Map<string, HTMLCanvasElement>();
  private stars: Star[] = [];
  private gridPhase = 0;
  private clock = 0;
  private speedNow = 0.35;
  private reducedMotion = false;

  constructor(canvas: HTMLCanvasElement, reducedMotion = false) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas 2D is not supported in this browser.');
    this.ctx = ctx;
    this.reducedMotion = reducedMotion;
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  resize(cssW: number, cssH: number, dpr: number): void {
    const w = Math.max(1, cssW);
    const h = Math.max(1, cssH);
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.scale = h / WORLD_HEIGHT;
    this.worldW = w / this.scale;
    this.sprites.clear();
    this.initStars();
  }

  render(dt: number, mode: RenderMode, engine: GameEngine): void {
    const ctx = this.ctx;
    const canvas = this.canvas;

    // Clear in device pixels.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Background speed target: idle drift in menus, faster as the run heats up.
    let targetSpeed = 0.35;
    if (mode === 'playing') targetSpeed = clamp(0.55 + engine.time * 0.05, 0.55, 2.4);
    else if (mode === 'paused') targetSpeed = 0.05;
    else if (mode === 'gameover') targetSpeed = 0.22;

    this.speedNow += (targetSpeed - this.speedNow) * (1 - Math.exp(-3.2 * dt));
    this.clock += dt;
    this.gridPhase = (this.gridPhase + dt * this.speedNow * 0.36) % 10000;
    this.updateStars(dt);

    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    this.drawBackground(ctx);

    if (mode === 'menu') {
      this.drawAttract(ctx);
      return;
    }

    const shake = engine.shake * (this.reducedMotion ? 0.3 : 1);
    ctx.save();
    if (shake > 0.05) {
      ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
    }
    engine.particles.draw(ctx);
    this.drawPickups(ctx, engine);
    this.drawObstacles(ctx, engine);
    this.drawPlayer(ctx, engine.player, this.clock);
    if (engine.shieldTime > 0 && engine.player.alive) {
      this.drawShield(ctx, engine.player, engine.shieldTime, this.clock);
    }
    this.drawFloaters(ctx, engine);
    ctx.restore();

    if (engine.flash > 0.01) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(${engine.flashRgb},${(engine.flash * 0.3).toFixed(3)})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  destroy(): void {
    this.sprites.clear();
    this.stars.length = 0;
  }

  // ------------------------------------------------------------------------
  // Background
  // ------------------------------------------------------------------------

  private initStars(): void {
    const count = clamp(Math.round((this.worldW * WORLD_HEIGHT) / 8800), 70, 130);
    this.stars = [];
    for (let i = 0; i < count; i++) {
      this.stars.push(this.makeStar(rand(0, WORLD_HEIGHT + 24), true));
    }
  }

  private makeStar(y: number, randomY: boolean): Star {
    const z = rand(0.22, 1);
    const rgb = STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)];
    return {
      x: rand(0, this.worldW),
      y: randomY ? y : -rand(4, 24),
      z,
      size: 0.9 + z * 2.1,
      phase: rand(0, TAU),
      twinkle: rand(0.6, 2.6),
      alpha: rand(0.3, 0.85),
      fill: `rgb(${rgb})`,
    };
  }

  private updateStars(dt: number): void {
    const fall = 12 + this.speedNow * 58;
    const limit = WORLD_HEIGHT + 26;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      s.y += s.z * fall * dt;
      if (s.y > limit) {
        // Respawn above the top edge at a new column.
        this.stars[i] = this.makeStar(-rand(4, 26), false);
      }
    }
  }

  private drawBackground(ctx: CanvasRenderingContext2D): void {
    const W = this.worldW;
    const H = WORLD_HEIGHT;
    const horizon = H * 0.2;
    const vpx = W / 2;

    // Perspective floor grid.
    ctx.save();
    const grad = ctx.createLinearGradient(0, horizon, 0, H);
    grad.addColorStop(0, 'rgba(124,92,255,0)');
    grad.addColorStop(0.22, 'rgba(124,92,255,0.2)');
    grad.addColorStop(0.6, 'rgba(99,102,241,0.2)');
    grad.addColorStop(1, 'rgba(56,189,248,0.32)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.1;

    // Vertical rays converging on the horizon.
    ctx.beginPath();
    const rays = 8;
    for (let i = -rays; i <= rays; i++) {
      const xb = vpx + (i / rays) * W * 1.0;
      ctx.moveTo(vpx, horizon);
      ctx.lineTo(xb, H);
    }
    ctx.stroke();

    // Horizontal rungs with perspective spacing, scrolling toward the viewer.
    const N = 11;
    for (let k = 0; k < N; k++) {
      const u = ((k + this.gridPhase) % N) / N;
      const y = horizon + (H - horizon) * Math.pow(u, 2.4);
      if (y < horizon + 3) continue;
      const t = (y - horizon) / (H - horizon);
      const half = W * t;
      ctx.globalAlpha = clamp(u * 2.2, 0, 1) * 0.9;
      ctx.beginPath();
      ctx.moveTo(vpx - half, y);
      ctx.lineTo(vpx + half, y);
      ctx.stroke();
    }
    ctx.restore();

    // Starfield.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.stars) {
      const tw = 0.55 + 0.45 * Math.sin(this.clock * s.twinkle + s.phase);
      ctx.globalAlpha = s.alpha * tw;
      ctx.fillStyle = s.fill;
      const size = s.size * (0.8 + 0.35 * tw);
      const streak = s.z * this.speedNow * 3.4;
      ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size + streak);
    }
    ctx.restore();
  }

  /** Ambient decorative scene behind the main menu. */
  private drawAttract(ctx: CanvasRenderingContext2D): void {
    const W = this.worldW;
    const H = WORLD_HEIGHT;
    const t = this.clock;

    // Ghost hazards drifting down.
    for (const g of GHOSTS) {
      const w = clamp(g.w * (W / 750), g.w * 0.8, g.w * 1.35);
      const span = H + 300;
      const y = ((g.phase * span + t * g.speed * 1.6) % span) - 150;
      const x = clamp(g.fx * W + Math.sin(t * 0.45 + g.phase * 9) * g.sway, w / 2 + 10, W - w / 2 - 10);
      const o: Obstacle = { id: 0, kind: g.kind, x, y, w, h: g.h, vx: 0, vy: 0, phase: 0 };
      ctx.save();
      ctx.globalAlpha = 0.3;
      const sprite = this.obstacleSprite(o);
      ctx.drawImage(
        sprite,
        o.x - o.w / 2 - OBSTACLE_PAD,
        o.y - o.h / 2 - OBSTACLE_PAD,
        o.w + OBSTACLE_PAD * 2,
        o.h + OBSTACLE_PAD * 2,
      );
      ctx.restore();
    }

    // A gold pickup hint.
    const span = H + 260;
    const py = ((0.5 * span + t * 58) % span) - 130;
    const px = clamp(W * 0.24 + Math.sin(t * 0.6) * W * 0.04, 70, W - 70);
    ctx.save();
    ctx.translate(px, py);
    ctx.globalAlpha = 0.55;
    ctx.rotate(Math.sin(t * 1.3) * 0.3);
    const ps = this.pickupSprite('bonus');
    const pr = PICKUP_SPRITE_R;
    ctx.drawImage(ps, -(pr + PICKUP_PAD), -(pr + PICKUP_PAD), (pr + PICKUP_PAD) * 2, (pr + PICKUP_PAD) * 2);
    ctx.restore();

    // Idle hero orb near the bottom.
    const hero: PlayerView = {
      x: W / 2 + Math.sin(t * 0.7) * 6,
      y: H * 0.85 + Math.sin(t * 2.1) * 7,
      radius: PLAYER.radius * 1.25,
      vx: 0,
      tilt: 0,
      pulse: 0,
      alive: true,
    };
    this.drawPlayer(ctx, hero, t);
  }

  // ------------------------------------------------------------------------
  // Sprites
  // ------------------------------------------------------------------------

  private makeSprite(key: string, wUnits: number, hUnits: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const cached = this.sprites.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(wUnits * PX));
    canvas.height = Math.max(2, Math.ceil(hUnits * PX));
    const c = canvas.getContext('2d');
    if (c) {
      c.setTransform(PX, 0, 0, PX, 0, 0);
      draw(c);
    }
    this.sprites.set(key, canvas);
    return canvas;
  }

  private obstacleSprite(o: Obstacle): HTMLCanvasElement {
    const w = Math.max(16, Math.round(o.w));
    const h = Math.max(16, Math.round(o.h));
    const key = `o:${o.kind}:${w}:${h}`;
    return this.makeSprite(key, w + OBSTACLE_PAD * 2, h + OBSTACLE_PAD * 2, (c) => {
      c.translate(OBSTACLE_PAD, OBSTACLE_PAD);
      const radius = o.kind === 'slab' ? 7 : o.kind === 'drifter' ? 16 : o.kind === 'pillar' ? 12 : 10;
      const isDrifter = o.kind === 'drifter';

      // Outer bloom.
      c.save();
      c.shadowColor = isDrifter ? 'rgba(255,45,160,0.95)' : 'rgba(255,35,80,0.95)';
      c.fillStyle = isDrifter ? 'rgba(255,45,138,0.6)' : 'rgba(255,45,85,0.6)';
      c.shadowBlur = 22 * PX;
      roundRectPath(c, 0, 0, w, h, radius);
      c.fill();
      c.shadowBlur = 9 * PX;
      c.fill();
      c.restore();

      // Body gradient.
      const body = c.createLinearGradient(0, 0, 0, h);
      if (isDrifter) {
        body.addColorStop(0, '#ff9be4');
        body.addColorStop(0.34, '#ff2d8a');
        body.addColorStop(0.8, '#c21462');
        body.addColorStop(1, '#7c0b3c');
      } else {
        body.addColorStop(0, '#ff8296');
        body.addColorStop(0.3, '#ff3059');
        body.addColorStop(0.76, '#d4133f');
        body.addColorStop(1, '#8a0b2b');
      }
      c.fillStyle = body;
      roundRectPath(c, 0, 0, w, h, radius);
      c.fill();

      // Glossy inner glass.
      const gloss = c.createLinearGradient(0, 0, 0, h);
      gloss.addColorStop(0, 'rgba(255,255,255,0.46)');
      gloss.addColorStop(0.28, 'rgba(255,220,226,0.14)');
      gloss.addColorStop(0.62, 'rgba(70,0,18,0.06)');
      gloss.addColorStop(1, 'rgba(36,0,10,0.42)');
      c.fillStyle = gloss;
      roundRectPath(c, 2.6, 2.6, w - 5.2, h - 5.2, Math.max(3, radius - 2));
      c.fill();

      // Bright neon core bar.
      const core = c.createLinearGradient(0, h * 0.3, 0, h * 0.7);
      core.addColorStop(0, 'rgba(255,255,255,0)');
      core.addColorStop(0.5, 'rgba(255,240,243,0.92)');
      core.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = core;
      roundRectPath(c, 6, h * 0.3, w - 12, h * 0.4, 3);
      c.fill();

      // Drifter chevrons.
      if (isDrifter && w > 34) {
        c.fillStyle = 'rgba(255,235,250,0.85)';
        for (const offset of [-w * 0.16, w * 0.16]) {
          c.beginPath();
          c.moveTo(w / 2 + offset - 7, h / 2);
          c.lineTo(w / 2 + offset + 2, h / 2 - 6);
          c.lineTo(w / 2 + offset + 2, h / 2 + 6);
          c.closePath();
          c.fill();
        }
      }

      // Rim light.
      c.lineWidth = 1.6;
      c.strokeStyle = isDrifter ? 'rgba(255,205,240,0.9)' : 'rgba(255,196,206,0.9)';
      roundRectPath(c, 0.9, 0.9, w - 1.8, h - 1.8, Math.max(2, radius - 0.9));
      c.stroke();
    });
  }

  private pickupSprite(kind: PickupKind): HTMLCanvasElement {
    const R = PICKUP_SPRITE_R;
    const pad = PICKUP_PAD;
    return this.makeSprite(`p:${kind}`, (R + pad) * 2, (R + pad) * 2, (c) => {
      c.translate(R + pad, R + pad);

      // Baked halo.
      const halo = c.createRadialGradient(0, 0, R * 0.4, 0, 0, R * 2.3);
      halo.addColorStop(0, 'rgba(255,197,61,0.6)');
      halo.addColorStop(0.42, 'rgba(255,170,30,0.24)');
      halo.addColorStop(1, 'rgba(255,170,30,0)');
      c.fillStyle = halo;
      c.beginPath();
      c.arc(0, 0, R * 2.3, 0, TAU);
      c.fill();

      if (kind === 'shield') {
        // Hexagon coin.
        hexPath(c, R * 0.96, 6, -Math.PI / 2);
        c.save();
        c.shadowColor = 'rgba(255,190,60,0.95)';
        c.shadowBlur = 16 * PX;
        c.fillStyle = '#ffc53d';
        c.fill();
        c.restore();

        const g = c.createLinearGradient(0, -R, 0, R);
        g.addColorStop(0, '#fffbe6');
        g.addColorStop(0.36, '#ffd166');
        g.addColorStop(0.74, '#ffab1f');
        g.addColorStop(1, '#d97706');
        c.fillStyle = g;
        hexPath(c, R * 0.96, 6, -Math.PI / 2);
        c.fill();
        c.lineWidth = 2.4;
        c.strokeStyle = 'rgba(255,248,220,0.95)';
        c.lineJoin = 'round';
        c.stroke();

        // Dark inset with a gold shield glyph.
        c.fillStyle = 'rgba(48,26,0,0.86)';
        hexPath(c, R * 0.66, 6, -Math.PI / 2);
        c.fill();
        c.fillStyle = g;
        shieldPath(c, R * 0.44);
        c.fill();
        c.strokeStyle = 'rgba(255,250,225,0.9)';
        c.lineWidth = 1.4;
        c.lineJoin = 'round';
        c.stroke();
      } else {
        // Round star coin.
        c.save();
        c.shadowColor = 'rgba(255,190,60,0.95)';
        c.shadowBlur = 16 * PX;
        c.fillStyle = '#ffc53d';
        c.beginPath();
        c.arc(0, 0, R * 0.92, 0, TAU);
        c.fill();
        c.restore();

        const g = c.createLinearGradient(0, -R, 0, R);
        g.addColorStop(0, '#fffbe6');
        g.addColorStop(0.36, '#ffd166');
        g.addColorStop(0.74, '#ffab1f');
        g.addColorStop(1, '#d97706');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, R * 0.92, 0, TAU);
        c.fill();
        c.lineWidth = 2.4;
        c.strokeStyle = 'rgba(255,248,220,0.95)';
        c.stroke();

        c.fillStyle = 'rgba(48,26,0,0.86)';
        c.beginPath();
        c.arc(0, 0, R * 0.64, 0, TAU);
        c.fill();

        c.fillStyle = g;
        starPath(c, R * 0.52, R * 0.2);
        c.fill();
        c.strokeStyle = 'rgba(255,250,225,0.9)';
        c.lineWidth = 1.3;
        c.lineJoin = 'round';
        c.stroke();
      }
    });
  }

  // ------------------------------------------------------------------------
  // World drawing
  // ------------------------------------------------------------------------

  private drawObstacles(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const o of engine.obstacles) {
      const sprite = this.obstacleSprite(o);
      ctx.drawImage(
        sprite,
        o.x - o.w / 2 - OBSTACLE_PAD,
        o.y - o.h / 2 - OBSTACLE_PAD,
        o.w + OBSTACLE_PAD * 2,
        o.h + OBSTACLE_PAD * 2,
      );
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const q of engine.pickups) {
      const r = q.radius;
      const bob = Math.sin(q.phase * 3 + this.clock * 3.4) * 3;
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 5 + q.phase * 2);
      ctx.save();
      ctx.translate(q.x, q.y + bob);

      // Pulsing halo.
      ctx.globalCompositeOperation = 'lighter';
      const haloR = r * (2.4 + pulse * 0.5);
      const halo = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, haloR);
      halo.addColorStop(0, `rgba(255,197,61,${(0.3 + 0.18 * pulse).toFixed(3)})`);
      halo.addColorStop(0.5, 'rgba(255,170,30,0.12)');
      halo.addColorStop(1, 'rgba(255,170,30,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';

      // Rotating dashed orbit.
      ctx.strokeStyle = `rgba(255,222,140,${(0.35 + 0.3 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([r * 0.5, r * 0.42]);
      ctx.lineDashOffset = -this.clock * 26;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.48, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      const sprite = this.pickupSprite(q.kind);
      if (q.kind === 'bonus') ctx.rotate(Math.sin(q.phase + this.clock * 2.4) * 0.3);
      const size = r + PICKUP_PAD;
      ctx.drawImage(sprite, -size, -size, size * 2, size * 2);
      ctx.restore();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerView, time: number): void {
    if (!p.alive) return;
    const r = p.radius * (1 + 0.28 * p.pulse);
    const tilt = p.tilt;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Cyan bloom.
    ctx.globalCompositeOperation = 'lighter';
    const glowR = r * (3.5 + 0.35 * Math.sin(time * 5.2));
    const glow = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, glowR);
    glow.addColorStop(0, 'rgba(56,189,248,0.5)');
    glow.addColorStop(0.4, 'rgba(34,211,238,0.2)');
    glow.addColorStop(1, 'rgba(34,211,238,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    // Orbiting energy arcs.
    ctx.lineCap = 'round';
    const ringR = r * 1.34;
    for (let i = 0; i < 3; i++) {
      const a0 = time * 1.7 + i * (TAU / 3);
      ctx.strokeStyle = i === 0 ? 'rgba(165,243,252,0.85)' : 'rgba(96,165,250,0.55)';
      ctx.lineWidth = i === 0 ? 2.6 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, ringR + i * 0.6, a0, a0 + 0.72);
      ctx.stroke();
    }

    // Body.
    const body = ctx.createRadialGradient(
      -r * 0.3 - tilt * r * 0.14,
      -r * 0.36,
      r * 0.08,
      0,
      0,
      r * 1.08,
    );
    body.addColorStop(0, '#f4feff');
    body.addColorStop(0.26, '#8df2ff');
    body.addColorStop(0.55, '#22c1e8');
    body.addColorStop(0.82, '#1d6fe0');
    body.addColorStop(1, '#3730a3');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // Hot core, biased toward the direction of travel.
    const coreX = tilt * r * 0.14;
    const core = ctx.createRadialGradient(coreX, 0, 0, coreX, 0, r * 0.64);
    core.addColorStop(0, 'rgba(255,255,255,0.95)');
    core.addColorStop(0.5, 'rgba(214,250,255,0.45)');
    core.addColorStop(1, 'rgba(214,250,255,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(coreX, 0, r * 0.64, 0, TAU);
    ctx.fill();

    // Rim.
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(207,250,254,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.1, 0, TAU);
    ctx.stroke();

    // Specular arc.
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(tilt * r * 0.1, 0, r - 4.4, -2.4, 0.5);
    ctx.stroke();

    ctx.restore();
  }

  private drawShield(ctx: CanvasRenderingContext2D, p: PlayerView, remaining: number, time: number): void {
    const baseR = p.radius * (1 + 0.28 * p.pulse) * SHIELD.radiusScale;
    const expiring = remaining < SHIELD.expireWarn;
    const blink = expiring ? 0.5 + 0.5 * Math.sin(time * 26) : 1;
    const pulse = 1 + 0.035 * Math.sin(time * 6.5);
    const R = baseR * pulse;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Golden bubble.
    ctx.globalCompositeOperation = 'lighter';
    const bubble = ctx.createRadialGradient(0, 0, R * 0.3, 0, 0, R * 1.28);
    bubble.addColorStop(0, `rgba(255,197,61,${(0.05 * blink).toFixed(3)})`);
    bubble.addColorStop(0.7, `rgba(255,197,61,${(0.11 * blink).toFixed(3)})`);
    bubble.addColorStop(0.92, `rgba(255,220,120,${(0.34 * blink).toFixed(3)})`);
    bubble.addColorStop(1, 'rgba(255,197,61,0)');
    ctx.fillStyle = bubble;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.28, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    // Rotating hexagon energy shield.
    ctx.rotate(time * 0.7);
    ctx.globalAlpha = blink;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,197,61,0.32)';
    ctx.lineWidth = 8.5;
    hexPath(ctx, R, 6, 0);
    ctx.stroke();

    const lg = ctx.createLinearGradient(-R, -R, R, R);
    lg.addColorStop(0, '#fff8dc');
    lg.addColorStop(0.5, '#ffc53d');
    lg.addColorStop(1, '#ff9f1c');
    ctx.strokeStyle = lg;
    ctx.lineWidth = 3.1;
    hexPath(ctx, R, 6, 0);
    ctx.stroke();

    // Counter-rotating dashed inner ring.
    ctx.rotate(-time * 1.9);
    ctx.setLineDash([R * 0.3, R * 0.26]);
    ctx.strokeStyle = 'rgba(255,236,179,0.75)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.84, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    // Orbiting sparks.
    ctx.rotate(time * 2.3);
    ctx.fillStyle = '#fff3c4';
    for (let i = 0; i < 3; i++) {
      const a = (i * TAU) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * R, Math.sin(a) * R, 3.4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFloaters(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (engine.floaters.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalCompositeOperation = 'lighter';
    for (const f of engine.floaters) {
      const k = f.life / f.maxLife;
      const elapsed = 1 - k;
      const appear = clamp(elapsed / 0.14, 0, 1);
      const fade = clamp(k / 0.42, 0, 1);
      const alpha = appear * fade;
      if (alpha <= 0.004) continue;
      const pop = 1 + 0.22 * Math.max(0, 1 - elapsed / 0.22);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `rgb(${f.rgb})`;
      ctx.font = `900 ${(f.size * pop).toFixed(1)}px ${FONT}`;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }
}

// --------------------------------------------------------------------------
// Path helpers
// --------------------------------------------------------------------------

function roundRectPath(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + radius, y);
  c.lineTo(x + w - radius, y);
  c.quadraticCurveTo(x + w, y, x + w, y + radius);
  c.lineTo(x + w, y + h - radius);
  c.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  c.lineTo(x + radius, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - radius);
  c.lineTo(x, y + radius);
  c.quadraticCurveTo(x, y, x + radius, y);
  c.closePath();
}

function hexPath(c: CanvasRenderingContext2D, r: number, sides: number, rotation: number): void {
  c.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i * TAU) / sides;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}

function shieldPath(c: CanvasRenderingContext2D, s: number): void {
  c.beginPath();
  c.moveTo(0, -s);
  c.lineTo(s * 0.82, -s * 0.6);
  c.lineTo(s * 0.82, s * 0.06);
  c.quadraticCurveTo(s * 0.82, s * 0.72, 0, s);
  c.quadraticCurveTo(-s * 0.82, s * 0.72, -s * 0.82, s * 0.06);
  c.lineTo(-s * 0.82, -s * 0.6);
  c.closePath();
}

function starPath(c: CanvasRenderingContext2D, outer: number, inner: number): void {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 4;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}
