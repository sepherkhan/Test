/**
 * Canvas 2D renderer. Draws the animated backdrop, hazards, pickups, the player orb,
 * particles and floating text. Sprites are pre-rendered and cached for speed on iPad.
 */

import { PLAYER, WORLD_HEIGHT } from './config';
import { clamp, rand, TAU } from './math';
import { drawOrbArt, drawShieldArt, getSkin, type SkinDef } from './skins';
import { getTheme, type ThemeDef } from './themes';
import type { GameEngine } from './engine';
import type { Obstacle, ObstacleKind, PickupKind, PlayerView, PowerKind } from './types';

export type RenderMode = 'menu' | 'playing' | 'paused' | 'gameover';

const FONT =
  '"Avenir Next", "Avenir", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/** Sprite resolution in pixels per world unit. */
const PX = 2;
/** Upper bound for the sprite cache. The oldest sprite is evicted first. */
const MAX_SPRITES = 48;
/** Upper bound for the floating-text font cache. */
const MAX_FONTS = 64;
const OBSTACLE_PAD = 22;
const PICKUP_PAD = 26;
const PICKUP_SPRITE_R = 27;

/** Power token colours as "r, g, b". */
const POWER_RGB: Record<PowerKind, string> = {
  slow: '0,229,255',
  ghost: '178,107,255',
  magnet: '156,255,58',
  double: '255,138,0',
  bomb: '255,46,136',
};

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

export class Renderer {
  worldW = 750;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private scale = 1;
  private sprites = new Map<string, HTMLCanvasElement>();
  /** Font strings keyed by rounded pixel size, so no string is built per frame. */
  private readonly fonts = new Map<string, string>();
  private stars: Star[] = [];
  private gridPhase = 0;
  private clock = 0;
  private speedNow = 0.35;
  private reducedMotion = false;
  private skin: SkinDef = getSkin(null);
  private theme: ThemeDef = getTheme(null);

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

  /** Change the orb look (also used by the shop preview to show a skin on the menu hero). */
  setSkin(skin: SkinDef): void {
    this.skin = skin;
  }

  /** Id of the skin currently drawn for the player orb. */
  currentSkinId(): string {
    return this.skin.id;
  }

  /** Change the backdrop theme: grid colours and star tint only. */
  setTheme(theme: ThemeDef): void {
    if (theme.id === this.theme.id) return;
    this.theme = theme;
    this.initStars();
  }

  currentThemeId(): string {
    return this.theme.id;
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
    this.drawPowerTokens(ctx, engine);
    this.drawObstacles(ctx, engine);
    this.drawPlayer(ctx, engine.player, this.clock, engine.time, engine.powers.ghost > 0);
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
    this.fonts.clear();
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
    const palette = this.theme.stars;
    const rgb = palette[Math.floor(Math.random() * palette.length)];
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
    const grid = this.theme.grid;

    // Slow hue drift inside the theme colours.
    const drift = 0.5 + 0.5 * Math.sin(this.clock * 0.05);
    const gridA = mixRgb(grid[0], grid[1], drift);
    const gridB = mixRgb(grid[1], grid[2], drift);

    // Perspective floor grid, tinted by the theme.
    ctx.save();
    const grad = ctx.createLinearGradient(0, horizon, 0, H);
    grad.addColorStop(0, `rgba(${gridA},0)`);
    grad.addColorStop(0.22, `rgba(${gridA},0.2)`);
    grad.addColorStop(0.6, `rgba(${gridB},0.2)`);
    grad.addColorStop(1, `rgba(${gridB},0.32)`);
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

  /** Ambient decorative scene behind the main menu (and the shop, which previews the orb here). */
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

    // Idle hero orb near the bottom, drawn with the active (or previewed) skin.
    const hero: PlayerView = {
      x: W / 2 + Math.sin(t * 0.7) * 6,
      y: H * 0.85 + Math.sin(t * 2.1) * 7,
      radius: PLAYER.radius * 1.25,
      vx: 0,
      tilt: 0,
      pulse: 0,
      alive: true,
    };
    this.drawPlayer(ctx, hero, t, t, false);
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
    // Bound the cache: evict the oldest sprite when it grows past the cap.
    if (this.sprites.size > MAX_SPRITES) {
      const oldest = this.sprites.keys().next().value;
      if (oldest !== undefined) this.sprites.delete(oldest);
    }
    return canvas;
  }

  /** Cached font string for a floating-text size. */
  private fontFor(size: number): string {
    const key = (Math.round(size * 10) / 10).toFixed(1);
    let font = this.fonts.get(key);
    if (!font) {
      font = `900 ${key}px ${FONT}`;
      if (this.fonts.size >= MAX_FONTS) this.fonts.clear();
      this.fonts.set(key, font);
    }
    return font;
  }

  private obstacleSprite(o: Obstacle, level = 1): HTMLCanvasElement {
    const w = Math.max(16, Math.round(o.w));
    const h = Math.max(16, Math.round(o.h));
    // Hazards turn slightly warmer as the level rises.
    const warmStep = clamp(Math.round(level) - 1, 0, 5);
    const key = `o:${o.kind}:${w}:${h}:${warmStep}`;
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

      // Warm tint with the level, kept inside the hazard colours.
      if (warmStep > 0) {
        c.save();
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = `rgba(255,140,0,${(warmStep * 0.05).toFixed(3)})`;
        c.fillRect(0, 0, w, h);
        c.restore();
      }
    });
  }

  /** Power tokens: one clear shape and colour per effect. */
  private drawPowerTokens(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const t of engine.powerTokens) {
      const rgb = POWER_RGB[t.kind];
      const r = t.radius;
      const bob = Math.sin(t.phase * 2.4) * 3;
      ctx.save();
      ctx.translate(t.x, t.y + bob);

      // Halo.
      ctx.globalCompositeOperation = 'lighter';
      const haloR = r * 2.1;
      const halo = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, haloR);
      halo.addColorStop(0, `rgba(${rgb},0.5)`);
      halo.addColorStop(0.55, `rgba(${rgb},0.16)`);
      halo.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';

      // Rotating dashed orbit.
      ctx.strokeStyle = `rgba(${rgb},0.6)`;
      ctx.lineWidth = 2;
      ctx.setLineDash([r * 0.5, r * 0.4]);
      ctx.lineDashOffset = -t.phase * 24;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.4, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      // Dark disc so the shape reads on any backdrop.
      ctx.fillStyle = 'rgba(6,10,24,0.82)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},0.9)`;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.strokeStyle = `rgb(${rgb})`;
      ctx.fillStyle = `rgb(${rgb})`;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      switch (t.kind) {
        case 'slow': {
          // Clock: a ring with two hands.
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.52, 0, TAU);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -r * 0.34);
          ctx.moveTo(0, 0);
          ctx.lineTo(r * 0.26, r * 0.12);
          ctx.stroke();
          break;
        }
        case 'ghost': {
          // Ghost body with two eyes.
          ctx.beginPath();
          ctx.arc(0, -r * 0.1, r * 0.46, Math.PI, 0);
          ctx.lineTo(r * 0.46, r * 0.42);
          ctx.lineTo(r * 0.2, r * 0.24);
          ctx.lineTo(0, r * 0.42);
          ctx.lineTo(-r * 0.2, r * 0.24);
          ctx.lineTo(-r * 0.46, r * 0.42);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(6,10,24,0.9)';
          ctx.beginPath();
          ctx.arc(-r * 0.16, -r * 0.12, r * 0.09, 0, TAU);
          ctx.arc(r * 0.16, -r * 0.12, r * 0.09, 0, TAU);
          ctx.fill();
          break;
        }
        case 'magnet': {
          // Horseshoe magnet.
          ctx.lineWidth = r * 0.26;
          ctx.beginPath();
          ctx.arc(0, -r * 0.06, r * 0.42, Math.PI, 0);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-r * 0.42, -r * 0.06);
          ctx.lineTo(-r * 0.42, r * 0.34);
          ctx.moveTo(r * 0.42, -r * 0.06);
          ctx.lineTo(r * 0.42, r * 0.34);
          ctx.stroke();
          break;
        }
        case 'double': {
          // Orange x2 badge.
          ctx.font = `900 ${(r * 0.86).toFixed(1)}px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('x2', 0, r * 0.04);
          break;
        }
        case 'bomb': {
          // White core with a magenta ring.
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.34, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = `rgb(${rgb})`;
          ctx.lineWidth = 3.4;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.56, 0, TAU);
          ctx.stroke();
          break;
        }
      }
      ctx.restore();
    }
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
      const sprite = this.obstacleSprite(o, engine.level);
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

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: PlayerView,
    time: number,
    runTime: number,
    ghost: boolean,
  ): void {
    if (!p.alive) return;
    const r = p.radius * (1 + 0.28 * p.pulse);
    ctx.save();
    ctx.translate(p.x, p.y);
    // Ghost: the orb turns half transparent for 4 s.
    if (ghost) ctx.globalAlpha = 0.5;
    drawOrbArt(ctx, this.skin, time, r, p.tilt, p.pulse, {
      runTime,
      reducedMotion: this.reducedMotion,
    });
    ctx.restore();
  }

  private drawShield(ctx: CanvasRenderingContext2D, p: PlayerView, remaining: number, time: number): void {
    const baseR = p.radius * (1 + 0.28 * p.pulse);
    ctx.save();
    ctx.translate(p.x, p.y);
    drawShieldArt(ctx, this.skin, remaining, time, baseR, this.reducedMotion);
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
      ctx.font = this.fontFor(f.size * pop);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }
}

// --------------------------------------------------------------------------
// Path helpers
// --------------------------------------------------------------------------

/** Blend two "r, g, b" colour strings. */
function mixRgb(a: string, b: string, k: number): string {
  const pa = a.split(',').map(Number);
  const pb = b.split(',').map(Number);
  if (pa.length < 3 || pb.length < 3) return a;
  const mix = (i: number) => Math.round(pa[i] + (pb[i] - pa[i]) * k);
  return `${mix(0)},${mix(1)},${mix(2)}`;
}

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
