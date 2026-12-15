/**
 * Canvas 2D renderer. Draws the animated backdrop, hazards, pickups, the player orb,
 * particles and floating text. Sprites are pre-rendered and cached for speed on iPad.
 */

import { PLAYER, POWER, WORLD_HEIGHT } from './config';
import { clamp, rand, TAU } from './math';
import { fanArms, MECH, splitterRects, wallSegments } from './mechanics';
import { drawOrbArt, drawShieldArt, getSkin, type SkinDef } from './skins';
import { getTheme, type ThemeDef } from './themes';
import type { GameEngine } from './engine';
import type { DuelView, QuickDuelView, QuickTokenView } from './duelSim';
import {
  quickMechGapCentre,
  quickMechGapWidth,
  type QuickMechEvent,
} from './quickMechanics';
import type { Obstacle, ObstacleKind, PickupKind, PlayerView, PowerKind, PowerSlot } from './types';

export type RenderMode = 'menu' | 'playing' | 'paused' | 'gameover';

const FONT =
  '"Avenir Next", "Avenir", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/** Upper bound for the sprite cache. The oldest sprite is evicted first. */
const MAX_SPRITES = 64;
/** Upper bound for cached radial halo canvases. */
const MAX_HALOS = 48;
/** Upper bound for the floating-text font cache. */
const MAX_FONTS = 64;
const OBSTACLE_PAD = 22;
const PICKUP_PAD = 26;
const PICKUP_SPRITE_R = 27;
const TOKEN_R = 24;
const TOKEN_PAD = 20;
const RIVAL_RGB = '255,62,165';
const DUEL_WALL_CODES: readonly string[] = ['WG', 'ST', 'DG', 'DR', 'MG', 'MF', 'CG'];
const DASH_NONE: number[] = [];
const DASH_8_5: number[] = [8, 5];
const DASH_9_6: number[] = [9, 6];
const DASH_9_7: number[] = [9, 7];
const DASH_10_7: number[] = [10, 7];
const DASH_10_8: number[] = [10, 8];
const DASH_12_8: number[] = [12, 8];
const DASH_12_9: number[] = [12, 9];
const DASH_14_10: number[] = [14, 10];

/** Power token colours as "r, g, b". */
const POWER_RGB: Record<PowerKind, string> = {
  slow: '0,229,255',
  ghost: '178,107,255',
  magnet: '156,255,58',
  double: '255,138,0',
  freeze: '223,247,255',
  aegis: '45,226,166',
  bomb: '255,46,136',
};

type HaloStops = ReadonlyArray<readonly [number, number, string]>;
const POWER_CSS_RGB = {} as Record<PowerKind, string>;
const POWER_HALO_KEY = {} as Record<PowerKind, string>;
const POWER_HALO_STOPS = {} as Record<PowerKind, HaloStops>;
for (const kind of Object.keys(POWER_RGB) as PowerKind[]) {
  const rgb = POWER_RGB[kind];
  POWER_CSS_RGB[kind] = `rgb(${rgb})`;
  POWER_HALO_KEY[kind] = `power:${rgb}`;
  POWER_HALO_STOPS[kind] = [
    [0, 0.5, rgb],
    [0.55, 0.16, rgb],
    [1, 0, rgb],
  ];
}
const RIVAL_HALO_KEY = 'power:rival';
const RIVAL_HALO_STOPS: HaloStops = [
  [0, 0.5, RIVAL_RGB],
  [0.55, 0.16, RIVAL_RGB],
  [1, 0, RIVAL_RGB],
];
const RIVAL_ICON_RGB = '255,160,210';
const RIVAL_ICON_CSS = `rgb(${RIVAL_ICON_RGB})`;
const DUEL_WALL_COLORS = {
  safeFill: 'rgba(120,240,255,0.05)',
  closeFill: 'rgba(255,196,80,0.05)',
  safeStroke: 'rgba(120,240,255',
  closeStroke: 'rgba(255,196,80',
  safeMark: 'rgba(120,240,255,0.95)',
  closeMark: 'rgba(255,196,80,0.95)',
  laneMark: 'rgba(110,255,210,0.98)',
  fanMark: 'rgba(110,255,210,0.85)',
} as const;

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
  /** Current sprite resolution in pixels per world unit (matches output pixels, 1..2). */
  private spritePx = 2;
  /** Offscreen-cached radial halos keyed by colour/stops, so no gradient is built per frame. */
  private readonly halos = new Map<string, HTMLCanvasElement>();
  private readonly duelTokenOwn: Partial<Record<PowerKind, HTMLCanvasElement>> = {};
  private readonly duelTokenRival: Partial<Record<PowerKind, HTMLCanvasElement>> = {};
  /** Cached background grid gradients keyed by theme and quantised drift. */
  private readonly bgGradients = new Map<string, CanvasGradient>();
  /** Font strings keyed by rounded pixel size, so no string is built per frame. */
  private readonly fonts = new Map<string, string>();
  private stars: Star[] = [];
  private gridPhase = 0;
  private clock = 0;
  private speedNow = 0.35;
  private reducedMotion = false;
  private shakeMode: 'off' | 'low' | 'full' = 'full';
  private skin: SkinDef = getSkin(null);
  private theme: ThemeDef = getTheme(null);
  // Campaign uses a fixed 1000 x 1000 field, centered in the canvas.
  private fixedField = false;
  private fieldX = 0;
  private fieldY = 0;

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

  /** Screen-shake setting: OFF = 0, LOW = 0.4x, FULL = 1x. Reduce Motion always gives 0. */
  setShakeMode(mode: 'off' | 'low' | 'full'): void {
    this.shakeMode = mode;
  }

  get shakeScale(): number {
    if (this.reducedMotion) return 0;
    if (this.shakeMode === 'off') return 0;
    if (this.shakeMode === 'low') return 0.4;
    return 1;
  }

  /** Campaign fixed field: the playfield is always 1000 x 1000 units, centered. */
  setFixedField(enabled: boolean): void {
    this.fixedField = enabled;
  }

  /** Playfield rectangle in CSS pixels (letterboxed in campaign, full canvas in Infinite). */
  get fieldRect(): { x: number; y: number; w: number; h: number } {
    return { x: this.fieldX, y: this.fieldY, w: this.worldW * this.scale, h: WORLD_HEIGHT * this.scale };
  }

  /** Current world-unit to CSS-pixel scale. */
  get scaleFactor(): number {
    return this.scale;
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
    if (this.fixedField) {
      this.scale = Math.min(w / 1000, h / 1000);
      this.worldW = 1000;
      this.fieldX = (w - 1000 * this.scale) / 2;
      this.fieldY = (h - 1000 * this.scale) / 2;
    } else {
      this.scale = h / WORLD_HEIGHT;
      this.worldW = w / this.scale;
      this.fieldX = 0;
      this.fieldY = 0;
    }
    this.sprites.clear();
    this.clearDuelTokenSprites();
    this.spritePx = clamp(this.dpr * this.scale, 1, 2);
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

    ctx.setTransform(
      this.dpr * this.scale,
      0,
      0,
      this.dpr * this.scale,
      this.dpr * this.fieldX,
      this.dpr * this.fieldY,
    );
    this.drawBackground(ctx);

    if (mode === 'menu') {
      this.drawAttract(ctx);
      return;
    }

    const shake = engine.shake * this.shakeScale;
    ctx.save();
    if (shake > 0.05) {
      ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
    }
    this.drawZones(ctx, engine);
    this.drawFans(ctx, engine);
    this.drawComboTrail(ctx, engine);
    engine.particles.draw(ctx);
    this.drawPickups(ctx, engine);
    this.drawPowerTokens(ctx, engine);
    this.drawWalls(ctx, engine);
    this.drawObstacles(ctx, engine);
    this.drawSplitters(ctx, engine);
    this.drawBouncers(ctx, engine);
    this.drawHomings(ctx, engine);
    this.drawLasers(ctx, engine);
    this.drawPlayer(ctx, engine.player, this.clock, engine.time, engine.powers.ghost > 0);
    if (engine.powers.freeze > 0 && engine.player.alive) {
      // Static frost veil: the same look with or without Reduce Motion.
      const k = clamp(engine.powers.freeze / POWER.freezeDuration, 0, 1);
      ctx.save();
      ctx.fillStyle = `rgba(223,247,255,${(0.04 + 0.03 * k).toFixed(3)})`;
      ctx.fillRect(0, 0, this.worldW, WORLD_HEIGHT);
      ctx.restore();
    }
    if (engine.shieldTime > 0 && engine.player.alive) {
      this.drawShield(ctx, engine.player, engine.shieldTime, this.clock);
    }
    this.drawGlows(ctx, engine);
    this.drawFloaters(ctx, engine);
    this.drawStarPops(ctx, engine);
    ctx.restore();
  }

  /**
   * Duel rendering: a fixed 1000 x 1000 world letterboxed inside the playfield band.
   * The same world size on every screen keeps both players on the same field.
   */
  renderDuel(dt: number, view: DuelView, band: { x: number; y: number; w: number; h: number }): void {
    const ctx = this.ctx;
    const canvas = this.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const W = 1000;
    const H = WORLD_HEIGHT;
    const scale = Math.max(0.0001, Math.min(band.w / W, band.h / H));
    const fx = band.x + (band.w - W * scale) / 2;
    const fy = band.y + (band.h - H * scale) / 2;

    const prevWorldW = this.worldW;
    this.worldW = W;
    const targetSpeed = clamp(0.55 + view.time * 0.05, 0.55, 2.4);
    this.speedNow += (targetSpeed - this.speedNow) * (1 - Math.exp(-3.2 * dt));
    this.clock += dt;
    this.gridPhase = (this.gridPhase + dt * this.speedNow * 0.36) % 10000;
    this.updateStars(dt);

    ctx.setTransform(this.dpr * scale, 0, 0, this.dpr * scale, this.dpr * fx, this.dpr * fy);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    this.drawBackground(ctx);
    const quick = view.quick;
    if (quick) this.drawDuelMechBase(ctx, view, quick);
    for (const o of view.hazards) {
      const q = o.q;
      // LS, FN and SZ use their own readable beam, arms and lane drawing.
      if (q && (q.code === 'LS' || q.code === 'FN' || q.code === 'SZ')) continue;
      const sprite = this.obstacleSprite(o, view.level);
      const x = o.x - o.w / 2;
      const y = o.y - o.h / 2;
      ctx.drawImage(sprite, x - OBSTACLE_PAD, y - OBSTACLE_PAD, o.w + OBSTACLE_PAD * 2, o.h + OBSTACLE_PAD * 2);
    }
    if (quick) {
      this.drawDuelMechOverlay(ctx, view, quick);
      this.drawDuelTokens(ctx, quick.rivalTokens, true);
      this.drawDuelTokens(ctx, quick.tokens, false);
    }
    const ghost = quick ? quick.powerups.powers.ghost > 0 : false;
    if (view.player.alive) this.drawPlayer(ctx, view.player, this.clock, view.time, ghost);
    if (quick && view.player.alive) {
      const p = quick.powerups;
      if (p.shieldTime > 0) {
        this.drawShield(ctx, view.player, p.shieldTime, this.clock);
        if (p.shieldCharges > 0) {
          ctx.save();
          ctx.translate(view.player.x, view.player.y);
          ctx.strokeStyle = 'rgba(45,226,166,0.75)';
          ctx.lineWidth = 3;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.arc(0, 0, view.player.radius * 1.62, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      }
      this.drawDuelEffectFrame(ctx, quick.powerups.powers, p.shieldTime, p.shieldCharges, W, H);
    }
    ctx.restore();
    this.worldW = prevWorldW;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fx + 0.5, fy + 0.5, W * scale - 1, H * scale - 1);
  }

  private clearDuelTokenSprites(): void {
    for (const kind of Object.keys(POWER_RGB) as PowerKind[]) {
      delete this.duelTokenOwn[kind];
      delete this.duelTokenRival[kind];
    }
  }

  destroy(): void {
    this.sprites.clear();
    this.clearDuelTokenSprites();
    this.halos.clear();
    this.bgGradients.clear();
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

    // Slow hue drift inside the theme colours. Quantised to 20 steps and cached, so the
    // gradient and its colour strings are not rebuilt every frame.
    const drift = Math.round((0.5 + 0.5 * Math.sin(this.clock * 0.05)) * 20) / 20;
    const gradKey = `${this.theme.id}:${drift.toFixed(2)}`;
    let grad = this.bgGradients.get(gradKey);
    if (!grad) {
      const gridA = mixRgb(grid[0], grid[1], drift);
      const gridB = mixRgb(grid[1], grid[2], drift);
      grad = ctx.createLinearGradient(0, horizon, 0, H);
      grad.addColorStop(0, `rgba(${gridA},0)`);
      grad.addColorStop(0.22, `rgba(${gridA},0.2)`);
      grad.addColorStop(0.6, `rgba(${gridB},0.2)`);
      grad.addColorStop(1, `rgba(${gridB},0.32)`);
      if (this.bgGradients.size >= 48) this.bgGradients.clear();
      this.bgGradients.set(gradKey, grad);
    }

    // Perspective floor grid, tinted by the theme.
    ctx.save();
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
    const px = this.spritePx;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(wUnits * px));
    canvas.height = Math.max(2, Math.ceil(hUnits * px));
    const c = canvas.getContext('2d');
    if (c) {
      c.setTransform(px, 0, 0, px, 0, 0);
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

  /** Cached radial halo canvas: built once from the same colour stops and drawn scaled. */
  private radialHalo(
    key: string,
    size: number,
    inner: number,
    stops: ReadonlyArray<readonly [number, number, string]>,
  ): HTMLCanvasElement {
    const cached = this.halos.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const c = canvas.getContext('2d');
    if (c) {
      const half = size / 2;
      const grad = c.createRadialGradient(half, half, half * inner, half, half, half);
      for (const [offset, alpha, rgb] of stops) grad.addColorStop(offset, `rgba(${rgb},${alpha})`);
      c.fillStyle = grad;
      c.fillRect(0, 0, size, size);
    }
    if (this.halos.size >= MAX_HALOS) this.halos.clear();
    this.halos.set(key, canvas);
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
      c.shadowBlur = 22 * this.spritePx;
      roundRectPath(c, 0, 0, w, h, radius);
      c.fill();
      c.shadowBlur = 9 * this.spritePx;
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
      // Reduce Motion: no bob or orbit spin; the token stays a still, readable badge.
      const bob = this.reducedMotion ? 0 : Math.sin(t.phase * 2.4) * 3;
      ctx.save();
      ctx.translate(t.x, t.y + bob);

      // Halo (offscreen-cached radial sprite, same colours). It matches the collect glow.
      ctx.globalCompositeOperation = 'lighter';
      const haloR = r * POWER.haloScale;
      const halo = this.radialHalo(POWER_HALO_KEY[t.kind], 96, 0.3 / 2.1, POWER_HALO_STOPS[t.kind]);
      ctx.drawImage(halo, -haloR, -haloR, haloR * 2, haloR * 2);
      ctx.globalCompositeOperation = 'source-over';

      // Rotating dashed orbit.
      ctx.strokeStyle = `rgba(${rgb},0.6)`;
      ctx.lineWidth = 2;
      ctx.setLineDash([r * 0.5, r * 0.4]);
      ctx.lineDashOffset = this.reducedMotion ? 0 : -t.phase * 24;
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

      this.drawPowerIcon(ctx, t.kind, r, rgb, POWER_CSS_RGB[t.kind]);
      ctx.restore();
    }
  }

  /** Icon paths shared by the solo tokens and the cached duel token sprites. */
  private drawPowerIcon(ctx: CanvasRenderingContext2D, kind: PowerKind, r: number, rgb: string, cssRgb?: string): void {
    const css = cssRgb ?? `rgb(${rgb})`;
    ctx.strokeStyle = css;
    ctx.fillStyle = css;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    switch (kind) {
      case 'slow': {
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
        ctx.font = this.fontFor(r * 0.86);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('x2', 0, r * 0.04);
        break;
      }
      case 'freeze': {
        ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI) / 3;
          const cx = Math.cos(a);
          const sy = Math.sin(a);
          ctx.beginPath();
          ctx.moveTo(-cx * r * 0.56, -sy * r * 0.56);
          ctx.lineTo(cx * r * 0.56, sy * r * 0.56);
          ctx.stroke();
          for (let d = 0; d < 2; d++) {
            const dir = d === 0 ? -1 : 1;
            const bx = cx * r * 0.34 * dir;
            const by = sy * r * 0.34 * dir;
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(bx - sy * r * 0.16 - cx * r * 0.16, by + cx * r * 0.16 - sy * r * 0.16);
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + sy * r * 0.16 - cx * r * 0.16, by - cx * r * 0.16 - sy * r * 0.16);
            ctx.stroke();
          }
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.12, 0, TAU);
        ctx.fill();
        break;
      }
      case 'aegis': {
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.56);
        ctx.lineTo(r * 0.44, -r * 0.36);
        ctx.lineTo(r * 0.44, r * 0.06);
        ctx.quadraticCurveTo(r * 0.4, r * 0.42, 0, r * 0.6);
        ctx.quadraticCurveTo(-r * 0.4, r * 0.42, -r * 0.44, r * 0.06);
        ctx.lineTo(-r * 0.44, -r * 0.36);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-r * 0.2, -r * 0.02);
        ctx.lineTo(r * 0.2, -r * 0.02);
        ctx.moveTo(0, -r * 0.22);
        ctx.lineTo(0, r * 0.18);
        ctx.stroke();
        break;
      }
      case 'bomb': {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = css;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.56, 0, TAU);
        ctx.stroke();
        break;
      }
    }
  }

  /** Cached badge sprite for one duel power token (own or rival style). */
  private duelTokenSprite(kind: PowerKind, rival: boolean): HTMLCanvasElement {
    const cache = rival ? this.duelTokenRival : this.duelTokenOwn;
    const hit = cache[kind];
    if (hit) return hit;
    const R = TOKEN_R;
    const pad = TOKEN_PAD;
    const rgb = rival ? RIVAL_RGB : POWER_RGB[kind];
    const sprite = this.makeSprite(`qt:${kind}:${rival ? 'r' : 'o'}`, (R + pad) * 2, (R + pad) * 2, (c) => {
      c.translate(R + pad, R + pad);
      // Dark disc with coloured rim so the badge reads on every palette.
      c.fillStyle = rival ? 'rgba(20,6,22,0.78)' : 'rgba(6,10,24,0.88)';
      c.beginPath();
      c.arc(0, 0, R * 0.92, 0, TAU);
      c.fill();
      c.strokeStyle = `rgba(${rgb},0.95)`;
      c.lineWidth = rival ? 2 : 3;
      if (rival) c.setLineDash([6, 4]);
      c.beginPath();
      c.arc(0, 0, R * 0.92, 0, TAU);
      c.stroke();
      c.setLineDash([]);
      // Outer ring: solid bright ring for your token, pink dashed ring for the rival copy.
      c.strokeStyle = `rgba(${rgb},${rival ? '0.75' : '0.55'})`;
      c.lineWidth = rival ? 2 : 2.5;
      if (rival) c.setLineDash([4, 5]);
      c.beginPath();
      c.arc(0, 0, R * 1.32, 0, TAU);
      c.stroke();
      c.setLineDash([]);
      const iconRgb = rival ? RIVAL_ICON_RGB : rgb;
      this.drawPowerIcon(c, kind, R, iconRgb, rival ? RIVAL_ICON_CSS : POWER_CSS_RGB[kind]);
      if (rival) {
        // Rival tag makes the copy unmistakable.
        c.setLineDash([]);
        c.fillStyle = 'rgb(255,62,165)';
        c.beginPath();
        c.arc(R * 0.72, -R * 0.72, R * 0.3, 0, TAU);
        c.fill();
        c.fillStyle = '#ffffff';
        c.font = this.fontFor(R * 0.42);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('R', R * 0.72, -R * 0.68);
      }
    });
    cache[kind] = sprite;
    return sprite;
  }

  private drawDuelTokens(ctx: CanvasRenderingContext2D, tokens: readonly QuickTokenView[], rival: boolean): void {
    if (tokens.length === 0) return;
    const pad = TOKEN_PAD;
    const size = (TOKEN_R + pad) * 2;
    for (const t of tokens) {
      const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.clock * 3.2 + t.index * 1.7);
      ctx.save();
      ctx.translate(t.x, t.y);
      if (rival) {
        ctx.globalAlpha = 0.62;
      } else {
        // Soft pocket halo behind the badge, cached offscreen; static with Reduce Motion.
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = this.reducedMotion ? 0.7 : 0.62 + 0.28 * pulse;
        const haloR = TOKEN_R * POWER.haloScale * (this.reducedMotion ? 1 : 0.92 + 0.14 * pulse);
        const halo = rival
          ? this.radialHalo(RIVAL_HALO_KEY, 96, 0.3 / 2.1, RIVAL_HALO_STOPS)
          : this.radialHalo(POWER_HALO_KEY[t.kind], 96, 0.3 / 2.1, POWER_HALO_STOPS[t.kind]);
        ctx.drawImage(halo, -haloR, -haloR, haloR * 2, haloR * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
      const scale = this.reducedMotion ? 1 : rival ? 0.94 : 1 + 0.04 * (pulse * 2 - 1);
      const half = (size * scale) / 2;
      const sprite = this.duelTokenSprite(t.kind, rival);
      ctx.drawImage(sprite, -half, -half, size * scale, size * scale);
      ctx.restore();
    }
  }

  /** Speed zone, laser warning column and fan warn ring, drawn under the hazards. */
  private drawDuelMechBase(ctx: CanvasRenderingContext2D, view: DuelView, quick: QuickDuelView): void {
    const mech = quick.mechanics;
    const mod = mech.modifiers;
    const code = mech.event?.code;
    const pulse = this.reducedMotion ? 0.6 : 0.55 + 0.25 * Math.sin(this.clock * 7);
    if (code === 'SZ' && mech.phase !== 'idle' && mod.zoneWidth > 0) {
      const left = mod.zoneX - mod.zoneWidth / 2;
      const active = mod.zoneActive;
      ctx.save();
      ctx.fillStyle = 'rgb(255,170,40)';
      ctx.globalAlpha = active ? 0.14 : 0.05 + 0.05 * pulse;
      ctx.fillRect(left, 0, mod.zoneWidth, WORLD_HEIGHT);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = active ? 'rgba(255,200,80,0.95)' : 'rgba(255,200,80,0.75)';
      ctx.lineWidth = 3;
      ctx.setLineDash(active ? DASH_NONE : DASH_10_8);
      ctx.beginPath();
      ctx.moveTo(left, 0);
      ctx.lineTo(left, WORLD_HEIGHT);
      ctx.moveTo(left + mod.zoneWidth, 0);
      ctx.lineTo(left + mod.zoneWidth, WORLD_HEIGHT);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (code === 'LS' && mech.phase === 'warning') {
      const left = mod.laserDir > 0 ? 0 : 1000 - MECH.laser.width;
      const alpha = this.reducedMotion ? 0.18 : 0.12 + 0.08 * pulse;
      ctx.save();
      ctx.fillStyle = 'rgb(255,180,50)';
      ctx.globalAlpha = alpha;
      ctx.fillRect(left, 0, MECH.laser.width, WORLD_HEIGHT);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,200,80,0.95)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash(DASH_12_9);
      ctx.strokeRect(left + 2, 0, MECH.laser.width - 4, WORLD_HEIGHT);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,214,102,0.95)';
      ctx.font = this.fontFor(20);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LASER', left + MECH.laser.width / 2, 160);
      ctx.restore();
    }
    if (code === 'LS' && mech.phase === 'active') {
      // Active beam uses the player's hazard x (already scaled by Slow / Freeze).
      for (const o of view.hazards) {
        if (!o.q || o.q.code !== 'LS') continue;
        const half = MECH.laser.width / 2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,150,40,0.38)';
        ctx.fillRect(o.x - half, 0, MECH.laser.width, WORLD_HEIGHT);
        ctx.fillStyle = 'rgba(255,205,120,0.55)';
        ctx.fillRect(o.x - half * 0.55, 0, MECH.laser.width * 0.55, WORLD_HEIGHT);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fillRect(o.x - 8, 0, 16, WORLD_HEIGHT);
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = 'rgba(255,200,80,0.95)';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(o.x - half + 2, 0, MECH.laser.width - 4, WORLD_HEIGHT);
        ctx.restore();
      }
    }
    if (code === 'FN' && mech.phase !== 'idle') {
      const hubX = mod.fanHubX;
      const hubY = MECH.fan.y;
      const active = mech.phase === 'active';
      const angle = active ? mod.fanAngle : 0;
      const k = clamp(mech.progress, 0, 1);
      ctx.save();
      // Safe boundary arc at the campaign safe radius.
      ctx.strokeStyle = active ? 'rgba(255,170,60,0.7)' : 'rgb(255,190,80)';
      ctx.globalAlpha = active ? 1 : 0.5 + 0.3 * pulse;
      ctx.lineWidth = 3;
      ctx.setLineDash(DASH_14_10);
      ctx.beginPath();
      ctx.arc(hubX, hubY, MECH.fan.safe, Math.PI, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!active) {
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = 'rgba(255,200,100,0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash(DASH_9_7);
        for (let i = 0; i < 3; i++) {
          ctx.save();
          ctx.translate(hubX, hubY);
          ctx.rotate((i * TAU) / 3);
          ctx.strokeRect(0, -MECH.fan.armW / 2, MECH.fan.armLen, MECH.fan.armW);
          ctx.restore();
        }
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(hubX, hubY, 46, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k));
        ctx.stroke();
      } else {
        ctx.globalAlpha = 0.95;
        for (let i = 0; i < 3; i++) {
          ctx.save();
          ctx.translate(hubX, hubY);
          ctx.rotate(angle + (i * TAU) / 3);
          ctx.fillStyle = 'rgba(255,150,60,0.92)';
          roundRectPath(ctx, 10, -MECH.fan.armW / 2, MECH.fan.armLen - 10, MECH.fan.armW, 12);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,240,200,0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(255,160,70,0.95)';
        ctx.beginPath();
        ctx.arc(hubX, hubY, 26, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /** Gap outlines, safe-lane corridors and arrow markers for the warning event. */
  private drawDuelMechOverlay(ctx: CanvasRenderingContext2D, view: DuelView, quick: QuickDuelView): void {
    const mech = quick.mechanics;
    const event = mech.event;
    if (!event || mech.phase === 'idle') return;
    const mod = mech.modifiers;
    const elapsed = mech.phase === 'active' ? this.duelLocalElapsed(view, event) : 0;
    const warn = mech.phase === 'warning';
    const blink = this.reducedMotion ? 0.65 : 0.5 + 0.22 * Math.sin(this.clock * 6);

    const gapCodes = event.code === 'WG' || event.code === 'MG' || event.code === 'DR' || event.code === 'ST' || event.code === 'DG' || event.code === 'CG' || event.code === 'MF' || event.code === 'PR' || event.code === 'CO' || event.code === 'CC' || event.code === 'SP';
    if (gapCodes) {
      const count = event.gaps.length > 1 ? 2 : 1;
      for (let gi = 0; gi < count; gi++) {
        const width = quickMechGapWidth(event, elapsed, gi);
        if (!(width > 4)) continue;
        const centre = quickMechGapCentre(event, elapsed, gi);
        const closing = event.code === 'ST' || (event.code === 'CG' && gi === 1);
        this.drawSafeCorridor(ctx, centre, width, closing, warn, blink);
      }
      if (event.code === 'CG') {
        for (let gi = 0; gi < count; gi++) {
          const width = quickMechGapWidth(event, elapsed, gi);
          if (!(width > 24)) continue;
          const centre = quickMechGapCentre(event, elapsed, gi);
          const closing = gi === 1;
          this.drawLaneMarker(ctx, centre, closing ? 'rgba(255,196,80,0.95)' : 'rgba(120,240,255,0.95)', closing);
        }
      }
    }
    // Clear gap outlines on every wall/segment group in the field.
    this.drawDuelWallGaps(ctx, view, event, elapsed);

    if (event.code === 'LS') {
      const safeX = mod.safeLaneX;
      const safeW = mod.safeLaneWidth;
      if (safeW > 0) {
        ctx.save();
        ctx.fillStyle = 'rgb(80,255,200)';
        ctx.globalAlpha = warn ? 0.06 : 0.05;
        ctx.fillRect(safeX, 0, safeW, WORLD_HEIGHT);
        ctx.fillStyle = 'rgb(110,255,210)';
        ctx.globalAlpha = warn ? blink + 0.25 : 0.9;
        ctx.lineWidth = 3;
        ctx.setLineDash(warn ? DASH_10_7 : DASH_NONE);
        ctx.strokeRect(safeX + 3, 0, safeW - 6, WORLD_HEIGHT);
        ctx.setLineDash([]);
        ctx.restore();
        this.drawLaneMarker(ctx, safeX + safeW / 2, DUEL_WALL_COLORS.laneMark, false);
      }
    } else if (event.code === 'FN') {
      const hubX = mod.fanHubX;
      const offset = MECH.fan.safe + 34;
      this.drawLaneMarker(ctx, clamp(hubX - offset, 34, 1000 - 34), DUEL_WALL_COLORS.fanMark, false);
      this.drawLaneMarker(ctx, clamp(hubX + offset, 34, 1000 - 34), DUEL_WALL_COLORS.fanMark, false);
    }
  }

  private duelLocalElapsed(view: DuelView, event: QuickMechEvent): number {
    for (const o of view.hazards) {
      if (o.q && o.q.eventIndex === event.index) return o.q.elapsed;
    }
    return Math.max(0, view.time - event.at);
  }

  private drawSafeCorridor(
    ctx: CanvasRenderingContext2D,
    centre: number,
    width: number,
    closing: boolean,
    warn: boolean,
    blink: number,
  ): void {
    const left = Math.max(0, centre - width / 2);
    const right = Math.min(1000, centre + width / 2);
    const alpha = warn ? blink : 0.9;
    ctx.save();
    ctx.fillStyle = closing ? DUEL_WALL_COLORS.closeFill : DUEL_WALL_COLORS.safeFill;
    ctx.fillRect(left, 0, Math.max(0, right - left), WORLD_HEIGHT);
    ctx.strokeStyle = closing ? 'rgb(255,196,80)' : 'rgb(120,240,255)';
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2.4;
    ctx.setLineDash(closing || warn ? DASH_9_6 : DASH_NONE);
    ctx.beginPath();
    ctx.moveTo(left, 0);
    ctx.lineTo(left, WORLD_HEIGHT);
    ctx.moveTo(right, 0);
    ctx.lineTo(right, WORLD_HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    this.drawLaneMarker(ctx, centre, closing ? DUEL_WALL_COLORS.closeMark : DUEL_WALL_COLORS.safeMark, closing);
  }

  /** Downward arrow marker in the safe lane, above the orb row. */
  private drawLaneMarker(ctx: CanvasRenderingContext2D, x: number, color: string, closing: boolean): void {
    const y = 760;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 18);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 20, y - 18);
    ctx.moveTo(x - 20, y + 2);
    ctx.lineTo(x, y + 20);
    ctx.lineTo(x + 20, y + 2);
    ctx.stroke();
    if (!closing) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y + 34, 5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Bright outline around the actual opening in every stage wall. No per-frame arrays. */
  private drawDuelWallGaps(
    ctx: CanvasRenderingContext2D,
    view: DuelView,
    event: QuickMechEvent,
    elapsed: number,
  ): void {
    const hazards = view.hazards;
    let drew = false;
    ctx.save();
    for (let i = 0; i < hazards.length; i++) {
      const a = hazards[i];
      const qa = a.q;
      if (!qa || qa.eventIndex !== event.index || DUEL_WALL_CODES.indexOf(qa.code) < 0 || a.w <= 0.5) continue;
      const aRight = a.x + a.w / 2;
      // Find the nearest wall segment to the right on the same event/wall row.
      let best = -1;
      let bestDx = Infinity;
      for (let j = 0; j < hazards.length; j++) {
        if (j === i) continue;
        const b = hazards[j];
        const qb = b.q;
        if (!qb || qb.eventIndex !== event.index || DUEL_WALL_CODES.indexOf(qb.code) < 0 || b.w <= 0.5) continue;
        if (Math.abs(b.y - a.y) > 4) continue;
        const bLeft = b.x - b.w / 2;
        const gap = bLeft - aRight;
        if (gap > -2 && gap < 40) continue; // touching piece of the same wall
        if (bLeft > aRight && gap < bestDx) {
          bestDx = gap;
          best = j;
        }
      }
      if (best < 0) continue;
      const b = hazards[best];
      const left = aRight;
      const right = b.x - b.w / 2;
      const gapW = right - left;
      if (gapW < 50) continue;
      const top = a.y - a.h / 2;
      const h = a.h;
      const centre = (left + right) / 2;
      const closing = event.code === 'ST' || (event.code === 'CG' && Math.abs(centre - quickMechGapCentre(event, elapsed, 1)) < gapW / 2 + 2);
      const color = closing ? DUEL_WALL_COLORS.closeMark : DUEL_WALL_COLORS.safeMark;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.setLineDash(closing ? DASH_8_5 : DASH_NONE);
      ctx.beginPath();
      ctx.moveTo(left + 4, top - 6);
      ctx.lineTo(right - 4, top - 6);
      ctx.lineTo(right - 4, top + h + 6);
      ctx.lineTo(left + 4, top + h + 6);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(centre - 12, top - 24);
      ctx.lineTo(centre + 12, top - 24);
      ctx.lineTo(centre, top - 8);
      ctx.closePath();
      ctx.fill();
      drew = true;
    }
    if (drew) ctx.setLineDash([]);
    ctx.restore();
  }

  /** Subtle tint and frames for Ghost, Freeze, Slow, Shield and the extra Aegis charge. */
  private drawDuelEffectFrame(
    ctx: CanvasRenderingContext2D,
    powers: Record<PowerSlot, number>,
    shieldTime: number,
    shieldCharges: number,
    W: number,
    H: number,
  ): void {
    const pulse = this.reducedMotion ? 1 : 0.82 + 0.18 * Math.sin(this.clock * 2.4);
    ctx.save();
    if (powers.freeze > 0) {
      ctx.fillStyle = 'rgba(223,247,255,0.055)';
      ctx.fillRect(0, 0, W, H);
      this.effectFrame(ctx, W, H, 5, 'rgb(223,247,255)', 0.55 * pulse, false);
    }
    if (powers.ghost > 0) {
      ctx.fillStyle = 'rgba(178,107,255,0.05)';
      ctx.fillRect(0, 0, W, H);
      this.effectFrame(ctx, W, H, 14, 'rgb(178,107,255)', 0.62 * pulse, true);
    }
    if (powers.slow > 0) {
      ctx.fillStyle = 'rgba(0,229,255,0.035)';
      ctx.fillRect(0, 0, W, H);
      this.effectFrame(ctx, W, H, 23, 'rgb(0,229,255)', 0.55 * pulse, false);
    }
    if (shieldTime > 0) {
      this.effectFrame(ctx, W, H, 32, 'rgb(255,197,61)', 0.5 * pulse, false);
      if (shieldCharges > 0) {
        this.effectFrame(ctx, W, H, 41, 'rgb(45,226,166)', 0.7 * pulse, true);
      }
    }
    ctx.restore();
  }

  private effectFrame(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    inset: number,
    color: string,
    alpha: number,
    dashed: boolean,
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 3;
    if (dashed) ctx.setLineDash(DASH_12_8);
    roundRectPath(ctx, inset, inset, W - inset * 2, H - inset * 2, 18);
    ctx.stroke();
    ctx.restore();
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
        c.shadowBlur = 16 * this.spritePx;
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
        c.shadowBlur = 16 * this.spritePx;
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
      const x = o.x - o.w / 2;
      const y = o.y - o.h / 2;
      ctx.drawImage(sprite, x - OBSTACLE_PAD, y - OBSTACLE_PAD, o.w + OBSTACLE_PAD * 2, o.h + OBSTACLE_PAD * 2);
    }
  }

  // ------------------------------------------------------------------------
  // Campaign mechanics
  // ------------------------------------------------------------------------

  private slabSprite(w: number, h: number, level: number): HTMLCanvasElement {
    return this.obstacleSprite(
      { id: 0, kind: 'slab', x: 0, y: 0, w, h, vx: 0, vy: 0, phase: 0 },
      level,
    );
  }

  private drawWallRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, level: number): void {
    if (w < 1) return;
    const sprite = this.slabSprite(Math.max(8, Math.round(w)), Math.max(8, Math.round(h)), level);
    ctx.drawImage(sprite, x - OBSTACLE_PAD, y - OBSTACLE_PAD, w + OBSTACLE_PAD * 2, h + OBSTACLE_PAD * 2);
  }

  private chevronDown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, s * 0.28);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - s, y - s * 0.5);
    ctx.lineTo(x, y + s * 0.5);
    ctx.lineTo(x + s, y - s * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  private chevronRight(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, s * 0.3);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - s * 0.5, y - s);
    ctx.lineTo(x + s * 0.5, y);
    ctx.lineTo(x - s * 0.5, y + s);
    ctx.stroke();
    ctx.restore();
  }

  private drawWalls(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const W = engine.world.width;
    const H = WORLD_HEIGHT;
    const t = this.clock;
    for (const w of engine.mechs.walls) {
      const top = w.y - w.h / 2;
      const segments = wallSegments(w, W);
      for (const seg of segments) {
        this.drawWallRect(ctx, seg.x, top, seg.w, w.h, engine.level);
      }
      // Gap markers.
      ctx.save();
      for (const g of w.gaps) {
        const alpha = clamp(1 - w.y / 1200, 0.25, 1);
        const half = g.width / 2;
        const closing = w.kind === 'CG' && w.closeIndex === w.gaps.indexOf(g);
        ctx.globalAlpha = alpha;
        if (g.width > 2) {
          ctx.strokeStyle = closing ? 'rgba(255,196,80,0.95)' : 'rgba(120,240,255,0.9)';
          ctx.lineWidth = 2.4;
          ctx.setLineDash(closing || w.kind === 'ST' ? [7, 5] : []);
          ctx.beginPath();
          ctx.moveTo(g.centre - half, top + 2);
          ctx.lineTo(g.centre - half, top + w.h - 2);
          ctx.moveTo(g.centre + half, top + 2);
          ctx.lineTo(g.centre + half, top + w.h - 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // Entry chevrons pointing at the safe gap.
        if (g.width > 8) {
          ctx.globalAlpha = alpha * 0.95;
          this.chevronDown(ctx, g.centre, top - 16 - 4 * Math.sin(t * 6), 9, closing ? 'rgba(255,196,80,0.95)' : 'rgba(120,240,255,0.95)');
        }
      }
      // Collapsing gap: CLOSING strip + ring timer.
      if (w.kind === 'CG') {
        const close = w.gaps[w.closeIndex];
        if (close) {
          const cx = close.centre;
          if (w.gaps[w.closeIndex].width < w.closeFrom - 1) {
            const k = 1 - w.gaps[w.closeIndex].width / Math.max(1, w.closeFrom);
            ctx.globalAlpha = clamp(1 - w.y / 1200, 0.3, 1);
            ctx.strokeStyle = 'rgba(255,180,60,0.95)';
            ctx.lineWidth = 3;
            const ringR = 20;
            ctx.beginPath();
            ctx.arc(cx, w.y, ringR, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k));
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,196,80,0.95)';
            ctx.font = `900 13px ${FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('CLOSING', cx, w.y);
          } else if (!w.triggered) {
            ctx.globalAlpha = 0.7;
            ctx.strokeStyle = 'rgba(255,180,60,0.7)';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 6]);
            ctx.strokeRect(cx - close.width / 2, top, close.width, w.h);
            ctx.setLineDash([]);
          }
        }
      }
      // Mirror flip: ghost of the final layout and two curved arrows.
      if (w.kind === 'MF' && !w.flipped) {
        const ghostY = MECH.mirror.flipY;
        ctx.globalAlpha = 0.45 + 0.15 * Math.sin(t * 5);
        ctx.strokeStyle = 'rgba(120,240,255,0.95)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([9, 7]);
        const finalGaps = w.flipFrom.map((c) => ({ centre: W - c, width: w.gaps[0]?.width ?? 240 }));
        const ghostSegs = wallSegments({ gaps: finalGaps }, W);
        for (const seg of ghostSegs) ctx.strokeRect(seg.x, ghostY - w.h / 2, seg.w, w.h);
        ctx.setLineDash([]);
        // Two curved arrows from the sides.
        for (const side of [0, 1]) {
          const dir = side === 0 ? 1 : -1;
          const ax = W / 2 + dir * (W * 0.32);
          const ay = top + w.h / 2;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo(ax + dir * 90, ay - 70, ax + dir * 170, ay);
          ctx.stroke();
          this.chevronRight(ctx, ax + dir * 160, ay, 8, 'rgba(120,240,255,0.95)');
        }
      }
      ctx.restore();
    }
    // Fade helper reference so unused warnings never fire.
    void H;
  }

  private drawBouncers(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const b of engine.mechs.bouncers) {
      if (b.y < -60) continue;
      const top = b.y - b.h / 2;
      // Fixed x lane guide from spawn to the bounce line.
      ctx.save();
      ctx.strokeStyle = 'rgba(255,120,90,0.28)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(b.x, top + b.h);
      ctx.lineTo(b.x, MECH.bouncer.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,150,80,0.6)';
      ctx.beginPath();
      ctx.moveTo(b.x - b.w * 0.7, MECH.bouncer.bottom + 6);
      ctx.lineTo(b.x + b.w * 0.7, MECH.bouncer.bottom + 6);
      ctx.stroke();
      ctx.restore();
      const sprite = this.obstacleSprite({ id: 0, kind: 'block', x: 0, y: 0, w: b.w, h: b.h, vx: 0, vy: 0, phase: 0 }, engine.level);
      ctx.drawImage(sprite, b.x - b.w / 2 - OBSTACLE_PAD, top - OBSTACLE_PAD, b.w + OBSTACLE_PAD * 2, b.h + OBSTACLE_PAD * 2);
      // Up arrow while it is rising.
      if (b.state === 'rise' || b.state === 'pause1') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,200,90,0.9)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x - 9, top - 14);
        ctx.lineTo(b.x, top - 24);
        ctx.lineTo(b.x + 9, top - 14);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawSplitters(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const s of engine.mechs.splitters) {
      const top = s.y - s.h / 2;
      // Ghost child outlines from spawn + cyan chevron at the future gap.
      if (s.splitT < 1) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = 'rgba(120,240,255,0.9)'; // cyan outline
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        const ghostW = MECH.splitter.childW;
        ctx.strokeRect(s.x - MECH.splitter.childOffset - ghostW / 2, top, ghostW, s.h);
        ctx.strokeRect(s.x + MECH.splitter.childOffset - ghostW / 2, top, ghostW, s.h);
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.95;
        this.chevronDown(ctx, s.x, top - 16, 9, 'rgba(120,240,255,0.95)');
        ctx.restore();
      }
      for (const seg of splitterRects(s)) {
        if (seg.w < 1) continue;
        this.drawWallRect(ctx, seg.x, top, seg.w, s.h, engine.level);
      }
    }
  }

  private drawHomings(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const p = engine.player;
    for (const h of engine.mechs.homings) {
      const top = h.y - h.h / 2;
      ctx.save();
      // Amber tether while it steers.
      if (!h.locked) {
        ctx.strokeStyle = 'rgba(255,190,80,0.55)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([8, 7]);
        ctx.beginPath();
        ctx.moveTo(h.x, h.y + h.h / 2);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // One-pulse lock ring when it locks x.
      if (h.locked) {
        const age = engine.time - h.lockedAt;
        if (age >= 0 && age < 0.5) {
          const k = age / 0.5;
          ctx.globalAlpha = 1 - k;
          ctx.strokeStyle = 'rgba(255,214,102,0.95)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(h.x, h.y, 24 + k * 46, 0, TAU);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = 'rgba(255,214,102,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.w * 0.72, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
      const sprite = this.obstacleSprite({ id: 0, kind: 'pillar', x: 0, y: 0, w: h.w, h: h.h, vx: 0, vy: 0, phase: 0 }, engine.level);
      ctx.drawImage(sprite, h.x - h.w / 2 - OBSTACLE_PAD, top - OBSTACLE_PAD, h.w + OBSTACLE_PAD * 2, h.h + OBSTACLE_PAD * 2);
    }
  }

  private drawLasers(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const l of engine.mechs.lasers) {
      const half = MECH.laser.width / 2;
      ctx.save();
      if (l.state === 'warn') {
        const k = clamp(l.t / Math.max(0.001, l.warnDur), 0, 1);
        const colX = l.side === 'left' ? 0 : this.worldW - MECH.laser.width;
        // Dashed amber column.
        const pulse = 0.55 + 0.25 * Math.sin(this.clock * 12);
        ctx.fillStyle = `rgba(255,180,50,${(0.12 + 0.08 * pulse).toFixed(3)})`;
        ctx.fillRect(colX, 0, MECH.laser.width, WORLD_HEIGHT);
        ctx.strokeStyle = 'rgba(255,200,80,0.95)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([12, 9]);
        ctx.strokeRect(colX + 2, 0, MECH.laser.width - 4, WORLD_HEIGHT);
        ctx.setLineDash([]);
        // Countdown bar.
        const barX = l.side === 'left' ? colX + MECH.laser.width + 16 : colX - 30;
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(barX, 220, 14, 360);
        ctx.fillStyle = 'rgba(255,196,80,0.95)';
        const bh = 360 * (1 - k);
        ctx.fillRect(barX, 220 + 360 - bh, 14, bh);
        // Direction arrows.
        for (let i = 0; i < 3; i++) {
          const ax = l.side === 'left' ? 140 + i * 90 : this.worldW - 140 - i * 90;
          const ay = WORLD_HEIGHT * 0.55;
          ctx.globalAlpha = 0.5 + 0.4 * Math.sin(this.clock * 8 - i * 0.8);
          this.chevronRight(ctx, ax, ay, 11, 'rgba(255,200,80,0.95)');
          if (l.side === 'right') {
            ctx.save();
            ctx.translate(ax, ay);
            ctx.scale(-1, 1);
            ctx.translate(-ax, -ay);
            this.chevronRight(ctx, ax, ay, 11, 'rgba(255,200,80,0.95)');
            ctx.restore();
          }
        }
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = 'rgba(255,214,102,0.95)';
        ctx.font = `900 20px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('LASER', colX + MECH.laser.width / 2, 170);
      } else {
        // Active beam.
        ctx.globalCompositeOperation = 'lighter';
        const grad = ctx.createLinearGradient(l.x - half, 0, l.x + half, 0);
        grad.addColorStop(0, 'rgba(255,140,30,0)');
        grad.addColorStop(0.22, 'rgba(255,170,50,0.55)');
        grad.addColorStop(0.5, 'rgba(255,245,210,0.95)');
        grad.addColorStop(0.78, 'rgba(255,170,50,0.55)');
        grad.addColorStop(1, 'rgba(255,140,30,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(l.x - half, 0, MECH.laser.width, WORLD_HEIGHT);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fillRect(l.x - 8, 0, 16, WORLD_HEIGHT);
        ctx.globalCompositeOperation = 'source-over';
        // Bright edge markers keep the beam easy to read.
        ctx.strokeStyle = 'rgba(255,200,80,0.95)';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(l.x - half + 2, 0, MECH.laser.width - 4, WORLD_HEIGHT);
      }
      ctx.restore();
    }
  }

  private drawFans(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const f of engine.mechs.fans) {
      const active = f.state === 'active';
      ctx.save();
      // Safe-area boundary arcs at hub +- 340.
      const warnArc = 0.5 + 0.3 * Math.sin(this.clock * 7);
      ctx.strokeStyle = active ? 'rgba(255,170,60,0.7)' : `rgba(255,190,80,${warnArc.toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(f.x, f.y, 340, Math.PI, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // Steady ring at the hub.
      ctx.strokeStyle = 'rgba(255,220,140,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 34, 0, TAU);
      ctx.stroke();
      if (!active) {
        // Ghost fan.
        ctx.globalAlpha = 0.5 + 0.2 * Math.sin(this.clock * 6);
        ctx.strokeStyle = 'rgba(255,200,100,0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash([9, 7]);
        for (const arm of fanArms({ x: f.x, y: f.y, angle: 0 })) {
          ctx.save();
          ctx.translate(arm.ax, arm.ay);
          ctx.rotate(arm.angle);
          ctx.strokeRect(0, -MECH.fan.armW / 2, MECH.fan.armLen, MECH.fan.armW);
          ctx.restore();
        }
        ctx.setLineDash([]);
        // Warn countdown ring.
        const k = clamp(f.t / Math.max(0.001, f.warnDur), 0, 1);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 46, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k));
        ctx.stroke();
      } else {
        // Spinning arms.
        ctx.globalAlpha = 0.95;
        for (const arm of fanArms(f)) {
          ctx.save();
          ctx.translate(arm.ax, arm.ay);
          ctx.rotate(arm.angle);
          const grad = ctx.createLinearGradient(0, 0, MECH.fan.armLen, 0);
          grad.addColorStop(0, 'rgba(255,220,140,0.95)');
          grad.addColorStop(1, 'rgba(255,90,60,0.95)');
          ctx.fillStyle = grad;
          roundRectPath(ctx, 10, -MECH.fan.armW / 2, MECH.fan.armLen - 10, MECH.fan.armW, 12);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,240,200,0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(255,160,70,0.95)';
        ctx.beginPath();
        ctx.arc(f.x, f.y, 26, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,200,0.95)';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawZones(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const z of engine.mechs.zones) {
      const active = z.state === 'active';
      const left = z.x - z.width / 2;
      ctx.save();
      const alpha = active ? 0.16 : 0.08 + 0.04 * Math.sin(this.clock * 7);
      const grad = ctx.createLinearGradient(left, 0, left + z.width, 0);
      grad.addColorStop(0, 'rgba(255,170,40,0)');
      grad.addColorStop(0.25, `rgba(255,170,40,${alpha + 0.12})`);
      grad.addColorStop(0.75, `rgba(255,170,40,${alpha + 0.12})`);
      grad.addColorStop(1, 'rgba(255,170,40,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(left, 0, z.width, WORLD_HEIGHT);
      // Steady border.
      ctx.strokeStyle = active ? 'rgba(255,200,80,0.95)' : 'rgba(255,200,80,0.75)';
      ctx.lineWidth = 3;
      ctx.setLineDash(active ? [] : [10, 8]);
      ctx.beginPath();
      ctx.moveTo(left, 0);
      ctx.lineTo(left, WORLD_HEIGHT);
      ctx.moveTo(left + z.width, 0);
      ctx.lineTo(left + z.width, WORLD_HEIGHT);
      ctx.stroke();
      ctx.setLineDash([]);
      // Amber chevrons moving up the lane.
      const shift = (this.clock * (active ? 150 : 60)) % 90;
      ctx.globalAlpha = active ? 0.85 : 0.55;
      for (let y = WORLD_HEIGHT - 40 + shift; y > 40; y -= 90) {
        ctx.save();
        ctx.translate(0, y);
        ctx.scale(1, -1);
        this.chevronDown(ctx, z.x, 0, 12, 'rgba(255,200,80,0.9)');
        ctx.restore();
      }
      if (!active) {
        const k = clamp(z.t / Math.max(0.001, z.warnDur), 0, 1);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = 'rgba(255,220,140,0.95)';
        ctx.font = `900 18px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('SPEED +35%', z.x, 130);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(z.x, 168, 20, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const q of engine.pickups) {
      const r = q.radius;
      const bob = Math.sin(q.phase * 3 + this.clock * 3.4) * 3;
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 5 + q.phase * 2);
      ctx.save();
      ctx.translate(q.x, q.y + bob);

      // Pulsing halo (offscreen-cached radial sprite, pulse quantised to 5%).
      ctx.globalCompositeOperation = 'lighter';
      const haloR = r * (2.4 + pulse * 0.5);
      const pQ = Math.round(pulse * 20) / 20;
      const halo = this.radialHalo(`pickup:${pQ.toFixed(2)}`, 96, 0.3 / (2.4 + pQ * 0.5), [
        [0, 0.3 + 0.18 * pQ, '255,197,61'],
        [0.5, 0.12, '255,170,30'],
        [1, 0, '255,170,30'],
      ]);
      ctx.drawImage(halo, -haloR, -haloR, haloR * 2, haloR * 2);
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

  /** Combo orb trail: up to 6 nodes, alpha 0.22 (newest) to 0.06 (oldest). No trail with Reduce Motion. */
  private drawComboTrail(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (this.reducedMotion || engine.comboTrail.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    for (let i = engine.comboTrail.length - 1; i >= 0; i--) {
      const n = engine.comboTrail[i];
      ctx.globalAlpha = n.alpha;
      ctx.fillStyle = 'rgb(53,242,255)';
      ctx.beginPath();
      ctx.arc(n.x, n.y, Math.max(4, 11 - i * 1.1), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** One-shot glows: local radial (shield) or whole-screen fill (bomb), capped at 0.18 and never pulsing. */
  private drawGlows(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (engine.glows.length === 0) return;
    ctx.save();
    for (const g of engine.glows) {
      let opacity = 0;
      if (g.age > 0 && g.age < g.up) {
        const t = clamp(g.age / Math.max(0.001, g.up), 0, 1);
        opacity = g.peak * (t * t * (3 - 2 * t));
      } else if (g.age >= g.up) {
        const t = clamp((g.age - g.up) / Math.max(0.001, g.down), 0, 1);
        opacity = g.peak * (1 - t * t * (3 - 2 * t));
      }
      if (opacity <= 0.004) continue;
      if (g.kind === 'screen') {
        ctx.fillStyle = `rgba(${g.rgb},${opacity.toFixed(3)})`;
        ctx.fillRect(0, 0, this.worldW, WORLD_HEIGHT);
      } else {
        const radius = 180;
        const halo = this.radialHalo(`glow:${g.rgb}`, 128, 8 / radius, [
          [0, 1, g.rgb],
          [1, 0, g.rgb],
        ]);
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = opacity;
        ctx.drawImage(halo, g.x - radius, g.y - radius, radius * 2, radius * 2);
        ctx.globalAlpha = prevAlpha;
      }
    }
    ctx.restore();
  }

  /** Star score numbers: start 36u above the star, rise 44u and fade over 650 ms. */
  private drawStarPops(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (engine.starPops.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalCompositeOperation = 'lighter';
    for (const s of engine.starPops) {
      const k = clamp(s.life / s.maxLife, 0, 1);
      const elapsed = 1 - k;
      const appear = clamp(elapsed / 0.08, 0, 1);
      const fade = clamp(k / 0.35, 0, 1);
      const alpha = appear * fade;
      if (alpha <= 0.004) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `rgb(${s.rgb})`;
      ctx.font = this.fontFor(s.size);
      ctx.fillText(s.text, s.x, s.y);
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
