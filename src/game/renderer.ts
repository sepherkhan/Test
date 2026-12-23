/**
 * Canvas 2D renderer. Draws the animated backdrop, hazards, pickups, the player orb,
 * particles and floating text. Sprites are pre-rendered and cached for speed on iPad.
 */

import { PLAYER, POWER, WORLD_HEIGHT } from './config';
import { BOSS3 } from './boss3';
import { BOSS4 } from './boss4';
import { BOSS5 } from './boss5';
import { clamp, lerp, rand, TAU } from './math';
import { MECH, wallSegments, type WallEntity } from './mechanics';
import { drawOrbArt, drawShieldArt, getSkin, type SkinDef } from './skins';
import { GLOW_PALETTE, glowCache } from './glowCache';
import { releaseCanvas } from './canvasRecovery';
import { getTheme, type ThemeDef } from './themes';
import { drawBgTheme, getBgTheme, type BgThemeDef } from './backgroundThemes';
import { drawHazardMark, hazardMarkLayout, type HazardTypeId } from './hazardMarks';
import { LOW_FX_LIMITS, lowFxAmbientLimit } from './lowFx';
import type { GameEngine } from './engine';
import type { DuelView } from './duelSim';
import type { Obstacle, ObstacleKind, PickupKind, PlayerView, PowerKind } from './types';

export type RenderMode = 'menu' | 'playing' | 'paused' | 'gameover';

const FONT =
  '"Avenir Next", "Avenir", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/** Upper bound for the sprite cache. The oldest sprite is evicted first. */
const MAX_SPRITES = 64;
/** Upper bound for cached radial halo canvases. */
const MAX_HALOS = 48;
/** Upper bound for cached one-shot glow colours. */
const MAX_GLOW_COLORS = 24;
/** Upper bound for cached slab sprites. */
const MAX_SLAB_SPRITES = 32;
/** Upper bound for the floating-text font cache. */
const MAX_FONTS = 64;
const OBSTACLE_PAD = 22;
const PICKUP_PAD = 26;
const PICKUP_SPRITE_R = 27;
const EMPTY_DASH: number[] = [];
const DASH_7_5: number[] = [7, 5];
const DASH_6_6: number[] = [6, 6];
const DASH_9_7: number[] = [9, 7];
const DASH_6_8: number[] = [6, 8];
const DASH_8_7: number[] = [8, 7];
const DASH_12_9: number[] = [12, 9];
const DASH_14_10: number[] = [14, 10];
const DASH_10_8: number[] = [10, 8];
/** BOSS 60 ECHO CORE bars under Calm Play: slower sweep and lower opacity. */
const BOSS60_CALM_BAR_SPEED = 0.4;
const BOSS60_CALM_BAR_ALPHA = 0.5;
/** Half-size of the cached lowFx orb sprite in world units (art radius 24 plus pad). */
const LOW_FX_ORB_HALF = 78;
/** Reserve headroom for any offscreen sprite cache build so all canvases stay within 40 calls. */
const LOW_FX_OFFSCREEN_RESERVE = 8;
const LOW_FX_MAIN_DRAW_BUDGET = LOW_FX_LIMITS.drawCalls - LOW_FX_OFFSCREEN_RESERVE;
const DRAW_CALL_METHODS = new Set<string>([
  'fill',
  'stroke',
  'fillRect',
  'strokeRect',
  'fillText',
  'strokeText',
  'drawImage',
  'putImageData',
]);

/** Power token colours as "r, g, b". */
const POWER_RGB: Record<PowerKind, string> = {
  slow: '0,229,255',
  ghost: '178,107,255',
  magnet: '156,255,58',
  double: '255,138,0',
  aegis: '45,226,166',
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

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private scale = 1;
  private sprites = new Map<string, HTMLCanvasElement>();
  /** Current sprite resolution in pixels per world unit (matches output pixels, 1..2). */
  private spritePx = 2;
  /** Offscreen-cached radial halos keyed by colour/stops, so no gradient is built per frame. */
  private readonly halos = new Map<string, HTMLCanvasElement>();
  /** Cached background grid gradients keyed by theme and quantised drift step (0..20). */
  private readonly bgGradients = new Map<string, CanvasGradient>();
  /** Font strings keyed by rounded pixel size, so no string is built per frame. */
  private readonly fonts = new Map<string, string>();
  private stars: Star[] = [];
  private readonly pickupHalos: Array<HTMLCanvasElement | undefined> = [];
  private readonly powerHalos = new Map<string, HTMLCanvasElement>();
  private readonly glowHalos = new Map<string, HTMLCanvasElement>();
  private readonly rgbFills = new Map<string, string>();
  private readonly slabSprites = new Map<string, HTMLCanvasElement>();
  private obstacleSpriteCache = new WeakMap<object, { w: number; h: number; kind: string; warm: number; typeId: HazardTypeId; boss: boolean; contrast: boolean; lowFx: boolean; sprite: HTMLCanvasElement }>();
  /** PASS K item 6: low-end visual caps and 40-draw-call frame budget. */
  private lowFx = false;
  private readonly lowFxBudget = { calls: 0, limit: LOW_FX_MAIN_DRAW_BUDGET };
  private lowFxDrawCalls = 0;
  private lowFxOrbSprite: HTMLCanvasElement | null = null;
  private lowFxOrbSkinId = '';
  private lowFxWrappedCtx: CanvasRenderingContext2D;
  private mirrorGhostCache = new WeakMap<object, { from: readonly number[]; width: number; segs: ReturnType<typeof wallSegments> }>();
  private readonly slabStub: Obstacle = { id: 0, kind: 'slab', x: 0, y: 0, w: 0, h: 0, vx: 0, vy: 0, phase: 0 };
  private readonly blockStub: Obstacle = { id: 0, kind: 'block', x: 0, y: 0, w: 0, h: 0, vx: 0, vy: 0, phase: 0 };
  private readonly pillarStub: Obstacle = { id: 0, kind: 'pillar', x: 0, y: 0, w: 0, h: 0, vx: 0, vy: 0, phase: 0 };
  private readonly attractGhostStubs: Obstacle[] = GHOSTS.map((g) => ({
    id: 0,
    kind: g.kind,
    x: 0,
    y: 0,
    w: g.w,
    h: g.h,
    vx: 0,
    vy: 0,
    phase: 0,
  }));
  private readonly attractHero: PlayerView = { x: 0, y: 0, radius: PLAYER.radius * 1.25, vx: 0, tilt: 0, pulse: 0, alive: true };
  private clock = 0;
  private reducedMotion = false;
  /** Real Reduce Motion (setting or OS), not Calm Play alone. */
  private reduceSetting = false;
  /** Last BOSS 60 gate drawn under Reduce Motion / Calm Play, held over a 1-frame group gap. */
  private boss60HeldGate: WallEntity | null = null;
  private boss60HeldAt = -1;
  private contrast = false;
  private noMovingBackground = false;
  private calm = false;
  private softer = false;
  private stillBg = false;
  private shakeMode: 'off' | 'low' | 'full' = 'full';
  private skin: SkinDef = getSkin(null);
  private theme: ThemeDef = getTheme(null);
  private bgTheme: BgThemeDef = getBgTheme(null);
  private bgThemeClock = 0;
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
    this.reduceSetting = reducedMotion;
    this.lowFxWrappedCtx = this.makeBudgetContext(ctx);
  }

  /**
   * value: effective Reduce Motion (setting/OS or Calm Play).
   * setting: the real Reduce Motion switch/OS state. Calm Play alone keeps it false.
   */
  setReducedMotion(value: boolean, setting = value): void {
    this.reducedMotion = value;
    this.reduceSetting = setting;
  }

  /**
   * Higher contrast changes only hazard mark ink (#000000) and adds 1 px to the
   * mark stroke. Hazard fills, glows, sizes and hitboxes stay unchanged.
   */
  setContrast(value: boolean): void {
    const next = Boolean(value);
    if (next === this.contrast) return;
    this.contrast = next;
    this.clearSpriteCaches();
  }

  /** Current higher-contrast flag used by hazard marks (read-only for tests). */
  get contrastMarkState(): boolean {
    return this.contrast;
  }

  /** PASS K item 6: lighter visual effects only; simulation is never read here. */
  setLowFx(value: boolean): void {
    const next = Boolean(value);
    if (next === this.lowFx) return;
    this.lowFx = next;
    this.clearSpriteCaches();
    this.clearLowFxOrb();
    this.initStars();
    if (next) this.prewarmLowFxSprites();
  }

  get lowFxActive(): boolean {
    return this.lowFx;
  }

  get lowFxFrameDrawCalls(): number {
    return this.lowFxDrawCalls;
  }

  get lowFxAmbientCount(): number {
    return this.lowFx ? lowFxAmbientLimit(this.stars.length, true) : this.stars.length;
  }

  private makeBudgetContext(target: CanvasRenderingContext2D): CanvasRenderingContext2D {
    const budget = this.lowFxBudget;
    const cache = new Map<PropertyKey, (...args: unknown[]) => unknown>();
    return new Proxy(target as unknown as Record<PropertyKey, unknown>, {
      get(t, prop) {
        const value = Reflect.get(t, prop);
        if (typeof value !== 'function') return value;
        let fn = cache.get(prop);
        if (!fn) {
          if (typeof prop === 'string' && DRAW_CALL_METHODS.has(prop)) {
            fn = (...args: unknown[]) => {
              if (budget.calls >= budget.limit) return undefined;
              budget.calls++;
              return value.apply(t, args);
            };
          } else {
            fn = (...args: unknown[]) => value.apply(t, args);
          }
          cache.set(prop, fn);
        }
        return fn;
      },
      set(t, prop, value) {
        Reflect.set(t, prop, value);
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  }

  /** Calm play: draw the grid, stars and colour drift without movement. */
  setNoMovingBackground(value: boolean): void {
    this.noMovingBackground = Boolean(value);
    this.stillBg = Boolean(value);
  }

  /** Calm play: lower the brightness of decorative background effects. */
  setSofterEffects(value: boolean): void {
    this.softer = Boolean(value);
  }

  /** Calm Play master, softer effects and static background. Reduce Motion always wins. */
  setCalm(calm: boolean, softer: boolean, stillBg: boolean): void {
    this.calm = Boolean(calm);
    this.softer = Boolean(softer);
    this.stillBg = Boolean(stillBg);
    this.noMovingBackground = Boolean(stillBg);
  }

  get calmActive(): boolean {
    return this.calm;
  }

  /** True when decorative pulses, twinkles and bobbing must stay still. */
  private get motionOff(): boolean {
    return this.reducedMotion || this.calm;
  }

  /**
   * BOSS 60 ECHO CORE bar motion. Reduce Motion wins: bars hold still.
   * Calm Play: slower, dimmer bars. Default: unchanged.
   */
  private get boss60BarMode(): 'normal' | 'rm' | 'calm' {
    if (this.reduceSetting) return 'rm';
    if (this.calm) return 'calm';
    return this.reducedMotion ? 'rm' : 'normal';
  }

  /** Screen-shake setting: OFF = 0, LOW = 0.4x, FULL = 1x. Reduce Motion always gives 0. */
  setShakeMode(mode: 'off' | 'low' | 'full'): void {
    this.shakeMode = mode;
  }

  get shakeScale(): number {
    if (this.reducedMotion || this.calm) return 0;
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
    this.clearLowFxOrb();
    if (this.lowFx) this.ensureLowFxOrbSprite();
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

  /** Change the flat playfield background theme (selected at run start). */
  setBgTheme(id: string | null | undefined): void {
    const next = getBgTheme(id);
    if (next.id === this.bgTheme.id) return;
    this.bgTheme = next;
  }

  currentBgThemeId(): string {
    return this.bgTheme.id;
  }

  /** Elapsed theme-shape clock; frozen at 0 under Calm Play, Reduce Motion or a hidden tab. */
  currentBgThemeOffset(): number {
    return this.bgThemeStatic() ? 0 : this.bgThemeClock;
  }

  private bgThemeStatic(): boolean {
    return this.reducedMotion || this.calm || this.stillBg || this.noMovingBackground || this.lowFx;
  }

  private advanceBgThemeClock(dt: number): void {
    if (this.bgThemeStatic()) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (Number.isFinite(dt) && dt > 0) this.bgThemeClock += dt;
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
    this.clearSpriteCaches();
    this.clearLowFxOrb();
    this.mirrorGhostCache = new WeakMap();
    this.spritePx = clamp(this.dpr * this.scale, 1, 2);
    this.initStars();
    if (this.lowFx) this.prewarmLowFxSprites();
  }

  /**
   * Swap in a fresh main canvas and 2D context after a backing-store failure.
   * Keeps renderer settings; drops baked sprite canvases so they rebuild on demand.
   */
  adoptCanvas(canvas: HTMLCanvasElement): boolean {
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d', { alpha: true });
    } catch {
      ctx = null;
    }
    if (!ctx) return false;
    this.canvas = canvas;
    this.ctx = ctx;
    this.lowFxWrappedCtx = this.makeBudgetContext(ctx);
    this.clearAllCaches();
    return true;
  }

  render(dt: number, mode: RenderMode, engine: GameEngine): void {
    const ctx = this.lowFx ? this.lowFxWrappedCtx : this.ctx;
    const canvas = this.canvas;
    if (this.lowFx) {
      this.lowFxBudget.calls = 0;
      this.lowFxDrawCalls = 0;
    }

    // Clear in device pixels.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    this.clock += dt;
    this.advanceBgThemeClock(dt);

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
      // Q1 canvas confetti and level-clear edge flash stay above the attract scene
      // so they are still visible behind the clear / game-over card.
      if (engine.particles.items.length > 0) engine.particles.draw(ctx);
      this.drawEdgeFlash(ctx, engine);
      if (this.lowFx) this.lowFxDrawCalls = this.lowFxBudget.calls;
      return;
    }

    if (this.lowFx) {
      this.renderLowFxScene(ctx, engine);
      this.lowFxDrawCalls = this.lowFxBudget.calls;
      return;
    }

    const shake = engine.shake * this.shakeScale;
    ctx.save();
    if (shake > 0.05) {
      ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
    }
    this.drawZones(ctx, engine);
    this.drawFans(ctx, engine);
    this.drawBoss4Core(ctx, engine);
    this.drawComboTrail(ctx, engine);
    const bossQuiet = (engine.boss4Info.active || engine.boss3Info.active) && (this.reducedMotion || this.calm);
    if (!bossQuiet) engine.particles.draw(ctx);
    this.drawPickups(ctx, engine);
    this.drawPowerTokens(ctx, engine);
    this.drawWalls(ctx, engine);
    this.drawBoss5(ctx, engine);
    this.drawBoss4Sweepers(ctx, engine);
    this.drawObstacles(ctx, engine);
    this.drawSplitters(ctx, engine);
    this.drawBouncers(ctx, engine);
    this.drawHomings(ctx, engine);
    this.drawLasers(ctx, engine);
    this.drawBoss3Core(ctx, engine);
    this.drawBoss3Hazards(ctx, engine);
    this.drawPlayer(ctx, engine.player, this.clock, engine.time, engine.powers.ghost > 0);
    if ((this.calm || this.reducedMotion) && engine.hitTint > 0 && engine.player.alive) {
      // Hit feedback under Calm Play / Reduce Motion: still cyan border cue, no flash and no red.
      ctx.save();
      ctx.strokeStyle = '#35F2FF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(engine.player.x, engine.player.y, engine.player.radius + 5, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (engine.shieldTime > 0 && engine.player.alive) {
      this.drawShield(ctx, engine.player, engine.shieldTime, this.clock);
    }
    this.drawGlows(ctx, engine);
    this.drawFloaters(ctx, engine);
    this.drawStarPops(ctx, engine);
    ctx.restore();
    this.drawEdgeFlash(ctx, engine);
    this.drawStillEdgeCue(ctx, engine);
  }

  /** Low-end play frame: critical objects first, optional effects last within the 40-draw budget. */
  private renderLowFxScene(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const shake = engine.shake * this.shakeScale;
    ctx.save();
    if (shake > 0.05) {
      ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
    }
    this.drawZones(ctx, engine);
    this.drawFans(ctx, engine);
    this.drawBoss4Core(ctx, engine);
    this.drawPickups(ctx, engine);
    this.drawPowerTokens(ctx, engine);
    this.drawWalls(ctx, engine);
    this.drawBoss5(ctx, engine);
    this.drawBoss4Sweepers(ctx, engine);
    this.drawObstacles(ctx, engine);
    this.drawSplitters(ctx, engine);
    this.drawBouncers(ctx, engine);
    this.drawHomings(ctx, engine);
    this.drawLasers(ctx, engine);
    this.drawBoss3Core(ctx, engine);
    this.drawBoss3Hazards(ctx, engine);
    this.drawPlayer(ctx, engine.player, this.clock, engine.time, engine.powers.ghost > 0);
    if ((this.calm || this.reducedMotion) && engine.hitTint > 0 && engine.player.alive) {
      ctx.save();
      ctx.strokeStyle = '#35F2FF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(engine.player.x, engine.player.y, engine.player.radius + 5, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (engine.shieldTime > 0 && engine.player.alive) {
      this.drawShield(ctx, engine.player, engine.shieldTime, this.clock);
    }
    // Optional effects last: the budget can only trim these, never hazards or the orb.
    const bossQuiet = (engine.boss4Info.active || engine.boss3Info.active) && (this.reducedMotion || this.calm);
    if (!bossQuiet && engine.particles.items.length > 0) engine.particles.draw(ctx);
    this.drawFloaters(ctx, engine);
    this.drawStarPops(ctx, engine);
    ctx.restore();
    this.drawEdgeFlash(ctx, engine);
    this.drawStillEdgeCue(ctx, engine);
  }

  /** Pre-build lowFx sprites while toggling/resizing so frame budgets never pay cache builds. */
  private prewarmLowFxSprites(): void {
    if (!this.lowFx || typeof document === 'undefined') return;
    this.ensureLowFxOrbSprite();
    this.pickupSprite('bonus');
    this.pickupSprite('shield');
    for (const [stub, w, h, typeId] of [
      [this.blockStub, 60, 60, 'block'],
      [this.slabStub, 132, 40, 'slab'],
      [this.pillarStub, 48, 104, 'pillar'],
    ] as const) {
      stub.w = w;
      stub.h = h;
      this.obstacleSprite(stub, 1, typeId as HazardTypeId, false);
    }
  }

  /** Reduce Motion level-clear cue: a still cyan border, never a flash. */
  private drawStillEdgeCue(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (!this.motionOff || engine.stillFlash <= 0) return;
    ctx.save();
    ctx.strokeStyle = '#35F2FF';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, this.worldW - 8, WORLD_HEIGHT - 8);
    ctx.restore();
  }

  /** Q1 level-clear flash: a short stroke around the playfield edge. Never in calm or Reduce Motion. */
  private drawEdgeFlash(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (this.motionOff || engine.flash <= 0) return;
    const strength = clamp(engine.flash, 0, 1);
    const alpha = strength * (this.softer ? 0.4 : 0.68);
    if (alpha <= 0.01) return;
    const W = this.worldW;
    const H = WORLD_HEIGHT;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(${engine.flashRgb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 8 + 12 * strength;
    ctx.strokeRect(0, 0, W, H);
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.strokeRect(3, 3, W - 6, H - 6);
    ctx.restore();
  }

  /**
   * Duel rendering: a fixed 1000 x 1000 world letterboxed inside the playfield band.
   * The same world size on every screen keeps both players on the same field.
   */
  renderDuel(
    dt: number,
    view: DuelView,
    band: { x: number; y: number; w: number; h: number },
    powerCue: { kind: string; color: string; alpha: number } | null = null,
  ): void {
    const ctx = this.lowFx ? this.lowFxWrappedCtx : this.ctx;
    const canvas = this.canvas;
    if (this.lowFx) {
      this.lowFxBudget.calls = 0;
      this.lowFxDrawCalls = 0;
    }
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
    const prevScale = this.scale;
    this.worldW = W;
    this.clock += dt;
    this.advanceBgThemeClock(dt);

    ctx.setTransform(this.dpr * scale, 0, 0, this.dpr * scale, this.dpr * fx, this.dpr * fy);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    this.drawBackground(ctx);
    for (const o of view.hazards) {
      this.scale = scale;
      const sprite = this.obstacleSprite(o, view.level);
      const x = o.x - o.w / 2;
      const y = o.y - o.h / 2;
      ctx.drawImage(sprite, x - OBSTACLE_PAD, y - OBSTACLE_PAD, o.w + OBSTACLE_PAD * 2, o.h + OBSTACLE_PAD * 2);
    }
    if (view.player.alive) this.drawPlayer(ctx, view.player, this.clock, view.time, false);
    if (view.player.alive && powerCue) this.drawDuelPowerCue(ctx, view.player, powerCue);
    ctx.restore();
    this.worldW = prevWorldW;
    this.scale = prevScale;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fx + 0.5, fy + 0.5, W * scale - 1, H * scale - 1);
    if (this.lowFx) this.lowFxDrawCalls = this.lowFxBudget.calls;
  }

  // DEV_TOOLS_START
  /** Debug only (?debug): reset animated backdrop state for a deterministic still frame. */
  debugResetVisual(clock: number): void {
    this.clock = clock;
    this.bgThemeClock = clock;
  }
  // DEV_TOOLS_END

  /** Solid, static duel power-up cue. Additive alpha is capped at 0.25 (0.12 in Calm/RM). */
  private drawDuelPowerCue(
    ctx: CanvasRenderingContext2D,
    player: DuelView['player'],
    cue: { kind: string; color: string; alpha: number },
  ): void {
    const alpha = Math.max(0, Math.min(0.25, Number.isFinite(cue.alpha) ? cue.alpha : 0.12));
    if (alpha <= 0) return;
    const radius = cue.kind === 'shield' ? 46 : cue.kind === 'blink' ? 36 : 30;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = cue.color;
    ctx.lineWidth = cue.kind === 'shield' ? 3 : 2;
    ctx.beginPath();
    ctx.arc(player.x, player.y, radius, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  destroy(): void {
    this.clearAllCaches();
    this.stars.length = 0;
  }

  private clearSpriteCaches(): void {
    // slabSprites holds aliases to sprites owned by the sprites map.
    this.slabSprites.clear();
    for (const canvas of this.sprites.values()) releaseCanvas(canvas);
    this.sprites.clear();
    this.obstacleSpriteCache = new WeakMap();
  }

  private clearHaloCaches(): void {
    this.pickupHalos.length = 0;
    this.powerHalos.clear();
    this.glowHalos.clear();
    for (const canvas of this.halos.values()) releaseCanvas(canvas);
    this.halos.clear();
  }

  private clearLowFxOrb(): void {
    releaseCanvas(this.lowFxOrbSprite);
    this.lowFxOrbSprite = null;
    this.lowFxOrbSkinId = '';
  }

  private clearAllCaches(): void {
    this.clearSpriteCaches();
    this.clearHaloCaches();
    this.clearLowFxOrb();
    this.bgGradients.clear();
    this.fonts.clear();
    this.rgbFills.clear();
    this.mirrorGhostCache = new WeakMap();
  }

  // ------------------------------------------------------------------------
  // Background
  // ------------------------------------------------------------------------

  private initStars(): void {
    const baseCount = clamp(Math.round((this.worldW * WORLD_HEIGHT) / 8800), 70, 130);
    const count = this.lowFx ? lowFxAmbientLimit(baseCount, true) : baseCount;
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

  private drawBackground(ctx: CanvasRenderingContext2D): void {
    const W = this.worldW;
    const H = WORLD_HEIGHT;
    drawBgTheme(ctx, this.bgTheme.id, this.bgThemeClock, W, H, this.bgThemeStatic());
    if (this.lowFx) this.drawLowFxAmbient(ctx);
  }

  /** Low-end ambient dots: at most 12, static, no drift, one batched fill call. */
  private drawLowFxAmbient(ctx: CanvasRenderingContext2D): void {
    const count = lowFxAmbientLimit(this.stars.length, true);
    if (count <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#35F2FF';
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const s = this.stars[i];
      const x = clamp(s.x, 0, this.worldW);
      const y = clamp(s.y, 0, WORLD_HEIGHT);
      const r = 0.9 + (s.size - 0.9) * 0.6;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
    ctx.fill();
    ctx.restore();
  }

  /** Low-end orb art cached once per skin and scale; drawn as one drawImage per frame. */
  private ensureLowFxOrbSprite(): HTMLCanvasElement | null {
    if (!this.lowFx) return null;
    if (this.lowFxOrbSprite && this.lowFxOrbSkinId === this.skin.id) return this.lowFxOrbSprite;
    if (typeof document === 'undefined') return null;
    const px = Math.max(1, this.spritePx);
    const size = LOW_FX_ORB_HALF * 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(size * px));
    canvas.height = Math.max(2, Math.ceil(size * px));
    let c: CanvasRenderingContext2D | null = null;
    try {
      c = canvas.getContext('2d');
    } catch {
      c = null;
    }
    if (!c) {
      releaseCanvas(canvas);
      return null;
    }
    c.setTransform(px, 0, 0, px, 0, 0);
    c.translate(LOW_FX_ORB_HALF, LOW_FX_ORB_HALF);
    drawOrbArt(c, this.skin, 0, PLAYER.radius, 0, 0, { reducedMotion: true, runTime: 0 });
    this.lowFxOrbSprite = canvas;
    this.lowFxOrbSkinId = this.skin.id;
    return canvas;
  }

  /** Ambient decorative scene behind the main menu (and the shop, which previews the orb here). */
  private drawAttract(ctx: CanvasRenderingContext2D): void {
    const W = this.worldW;
    const H = WORLD_HEIGHT;
    const t = this.motionOff || this.stillBg ? 0 : this.clock;

    // Ghost hazards drifting down.
    ctx.save();
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < GHOSTS.length; i++) {
      const g = GHOSTS[i];
      const w = clamp(g.w * (W / 750), g.w * 0.8, g.w * 1.35);
      const span = H + 300;
      const y = ((g.phase * span + t * g.speed * 1.6) % span) - 150;
      const x = clamp(g.fx * W + Math.sin(t * 0.45 + g.phase * 9) * g.sway, w / 2 + 10, W - w / 2 - 10);
      const o = this.attractGhostStubs[i];
      o.x = x;
      o.y = y;
      o.w = w;
      o.h = g.h;
      const sprite = this.obstacleSprite(o);
      ctx.drawImage(
        sprite,
        o.x - o.w / 2 - OBSTACLE_PAD,
        o.y - o.h / 2 - OBSTACLE_PAD,
        o.w + OBSTACLE_PAD * 2,
        o.h + OBSTACLE_PAD * 2,
      );
    }
    ctx.restore();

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
    const hero = this.attractHero;
    hero.x = W / 2 + Math.sin(t * 0.7) * 6;
    hero.y = H * 0.85 + Math.sin(t * 2.1) * 7;
    this.drawPlayer(ctx, hero, t, t, false);
  }

  // ------------------------------------------------------------------------
  // Sprites
  // ------------------------------------------------------------------------

  private makeSprite(key: string, wUnits: number, hUnits: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const cached = this.sprites.get(key);
    if (cached && cached.width > 0 && cached.height > 0) return cached;
    if (cached) {
      this.sprites.delete(key);
      releaseCanvas(cached);
    }
    const px = this.spritePx;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(wUnits * px));
    canvas.height = Math.max(2, Math.ceil(hUnits * px));
    let c: CanvasRenderingContext2D | null = null;
    try {
      c = canvas.getContext('2d');
    } catch {
      c = null;
    }
    if (!c) {
      releaseCanvas(canvas);
      return canvas;
    }
    c.setTransform(px, 0, 0, px, 0, 0);
    draw(c);
    this.sprites.set(key, canvas);
    // Bound the cache: evict the oldest sprite when it grows past the cap.
    if (this.sprites.size > MAX_SPRITES) {
      const oldest = this.sprites.keys().next().value;
      if (oldest !== undefined) {
        const evicted = this.sprites.get(oldest);
        this.sprites.delete(oldest);
        if (evicted) {
          for (const [slabKey, slabCanvas] of this.slabSprites) {
            if (slabCanvas === evicted) this.slabSprites.delete(slabKey);
          }
          releaseCanvas(evicted);
        }
      }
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
    if (cached && cached.width > 0 && cached.height > 0) return cached;
    if (cached) {
      this.halos.delete(key);
      releaseCanvas(cached);
    }
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    let c: CanvasRenderingContext2D | null = null;
    try {
      c = canvas.getContext('2d');
    } catch {
      c = null;
    }
    if (!c) {
      releaseCanvas(canvas);
      return canvas;
    }
    const half = size / 2;
    const grad = c.createRadialGradient(half, half, half * inner, half, half, half);
    for (const [offset, alpha, rgb] of stops) grad.addColorStop(offset, `rgba(${rgb},${alpha})`);
    c.fillStyle = grad;
    c.fillRect(0, 0, size, size);
    if (this.halos.size >= MAX_HALOS) this.clearHaloCaches();
    this.halos.set(key, canvas);
    return canvas;
  }

  /** Cached `rgb(...)` fill string for a colour triplet. */
  private rgbFill(rgb: string): string {
    let fill = this.rgbFills.get(rgb);
    if (!fill) {
      if (this.rgbFills.size >= MAX_GLOW_COLORS) this.rgbFills.clear();
      fill = `rgb(${rgb})`;
      this.rgbFills.set(rgb, fill);
    }
    return fill;
  }

  /** Cached pickup halo for a quantised pulse step (0..20). */
  private pickupHalo(pQ: number): HTMLCanvasElement {
    const idx = Math.round(pQ * 20);
    let halo = this.pickupHalos[idx];
    if (!halo) {
      halo = this.radialHalo(`pickup:${idx}`, 96, 0.3 / (2.4 + pQ * 0.5), [
        [0, 0.3 + 0.18 * pQ, '255,197,61'],
        [0.5, 0.12, '255,170,30'],
        [1, 0, '255,170,30'],
      ]);
      this.pickupHalos[idx] = halo;
    }
    return halo;
  }

  /** Cached power-token halo per token kind. */
  private powerHalo(kind: PowerKind, rgb: string): HTMLCanvasElement {
    let halo = this.powerHalos.get(kind);
    if (!halo) {
      halo = this.radialHalo(`power:${rgb}`, 96, 0.3 / 2.1, [
        [0, 0.5, rgb],
        [0.55, 0.16, rgb],
        [1, 0, rgb],
      ]);
      this.powerHalos.set(kind, halo);
    }
    return halo;
  }

  /** Cached one-shot glow halo per colour (bounded by colour count). */
  private glowHalo(rgb: string): HTMLCanvasElement {
    let halo = this.glowHalos.get(rgb);
    if (!halo) {
      if (this.glowHalos.size >= MAX_GLOW_COLORS) {
        const oldest = this.glowHalos.keys().next().value;
        if (oldest !== undefined) this.glowHalos.delete(oldest);
      }
      halo = this.radialHalo(`glow:${rgb}`, 128, 8 / 180, [
        [0, 1, rgb],
        [1, 0, rgb],
      ]);
      this.glowHalos.set(rgb, halo);
    }
    return halo;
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

  private obstacleSprite(o: Obstacle, level = 1, markType?: HazardTypeId, boss = false): HTMLCanvasElement {
    const w = Math.max(16, Math.round(o.w));
    const h = Math.max(16, Math.round(o.h));
    const typeId: HazardTypeId =
      markType ?? (o.kind === 'drifter' ? 'drifter' : o.kind === 'pillar' ? 'pillar' : o.kind === 'slab' ? 'slab' : 'block');
    // Hazards turn slightly warmer as the level rises.
    const warmStep = clamp(Math.round(level) - 1, 0, 5);
    const cached = this.obstacleSpriteCache.get(o);
    if (
      cached &&
      cached.sprite.width > 0 &&
      cached.sprite.height > 0 &&
      cached.w === w &&
      cached.h === h &&
      cached.kind === o.kind &&
      cached.warm === warmStep &&
      cached.typeId === typeId &&
      cached.boss === boss &&
      cached.contrast === this.contrast &&
      cached.lowFx === this.lowFx
    ) {
      return cached.sprite;
    }
    const key = `o:${typeId}:${w}:${h}:${warmStep}:${this.contrast ? 1 : 0}:${boss ? 1 : 0}:${this.lowFx ? 'lf' : 'std'}`;
    const sprite = this.makeSprite(key, w + OBSTACLE_PAD * 2, h + OBSTACLE_PAD * 2, (c) => {
      this.paintObstacleSprite(c, o.kind, w, h, warmStep, typeId, boss);
    });
    this.obstacleSpriteCache.set(o, {
      w,
      h,
      kind: o.kind,
      warm: warmStep,
      typeId,
      boss,
      contrast: this.contrast,
      lowFx: this.lowFx,
      sprite,
    });
    return sprite;
  }

  private paintObstacleSprite(
    c: CanvasRenderingContext2D,
    kind: string,
    w: number,
    h: number,
    warmStep: number,
    typeId: HazardTypeId,
    boss = false,
  ): void {
    c.translate(OBSTACLE_PAD, OBSTACLE_PAD);
    const radius = kind === 'slab' ? 7 : kind === 'drifter' ? 16 : kind === 'pillar' ? 12 : 10;
    const isDrifter = kind === 'drifter';

    // Outer bloom: three stacked translucent rounded rects (no blur filter). LowFx turns it off.
    const bloomRgb = isDrifter ? GLOW_PALETTE.pink : '255,45,85';
    if (!this.lowFx) {
      for (const [pad, alpha] of [[12, 0.08], [7, 0.14], [3, 0.22]] as const) {
        c.fillStyle = `rgba(${bloomRgb},${alpha})`;
        roundRectPath(c, -pad, -pad, w + pad * 2, h + pad * 2, radius + pad);
        c.fill();
      }
    }

    // Body gradient (cached linear sprite, clipped to the rounded body).
    const body = glowCache.get(
      `obs-body:${isDrifter ? 'pink' : 'red'}`,
      isDrifter ? GLOW_PALETTE.pink : '255,45,85',
      64,
      (g, size) => {
        const grad = g.createLinearGradient(0, 0, 0, size);
        if (isDrifter) {
          grad.addColorStop(0, '#ff9be4');
          grad.addColorStop(0.34, '#ff2d8a');
          grad.addColorStop(0.8, '#c21462');
          grad.addColorStop(1, '#7c0b3c');
        } else {
          grad.addColorStop(0, '#ff8296');
          grad.addColorStop(0.3, '#ff3059');
          grad.addColorStop(0.76, '#d4133f');
          grad.addColorStop(1, '#8a0b2b');
        }
        g.fillStyle = grad;
        g.fillRect(0, 0, size, size);
      },
    );
    c.save();
    roundRectPath(c, 0, 0, w, h, radius);
    c.clip();
    c.drawImage(body, 0, 0, w, h);
    c.restore();

    // Glossy inner glass (cached linear sprite).
    const gloss = glowCache.get('obs-gloss', GLOW_PALETTE.white, 64, (g, size) => {
      const grad = g.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, 'rgba(255,255,255,0.46)');
      grad.addColorStop(0.28, 'rgba(255,220,226,0.14)');
      grad.addColorStop(0.62, 'rgba(70,0,18,0.06)');
      grad.addColorStop(1, 'rgba(36,0,10,0.42)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    });
    c.save();
    roundRectPath(c, 2.6, 2.6, w - 5.2, h - 5.2, Math.max(3, radius - 2));
    c.clip();
    c.drawImage(gloss, 2.6, 2.6, w - 5.2, h - 5.2);
    c.restore();

    // Bright neon core bar (cached linear sprite).
    const core = glowCache.get('obs-core', GLOW_PALETTE.white, 64, (g, size) => {
      const grad = g.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,240,243,0.92)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    });
    c.save();
    roundRectPath(c, 6, h * 0.3, w - 12, h * 0.4, 3);
    c.clip();
    c.drawImage(core, 6, h * 0.3, w - 12, h * 0.4);
    c.restore();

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

    // PASS J item 2: static cut-out shape mark after the hazard fill, in this
    // same sprite transform. Hitboxes and hazard geometry do not change.
    this.drawHazardMarks(c, w / 2, h / 2, w, h, typeId, isDrifter ? '#ff2d8a' : '#ff3059', boss);
  }

  /**
   * Draw the fixed hazard mark layout around (cx, cy) in world units. Mark sizes
   * are CSS pixels so they follow each hazard from 8 px to 28 px at any viewport.
   * No timers, pulses, spins, fades, flashes or sound: marks are static.
   */
  private drawHazardMarks(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    wWorld: number,
    hWorld: number,
    typeId: HazardTypeId,
    fill: string,
    boss = false,
  ): void {
    const scale = this.scale > 0 ? this.scale : 1;
    const marks = hazardMarkLayout(wWorld * scale, hWorld * scale, typeId, this.contrast, { fill, boss });
    if (marks.length === 0) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1 / scale, 1 / scale);
    for (const mark of marks) drawHazardMark(ctx, mark);
    ctx.restore();
  }

  /** Power tokens: one clear shape and colour per effect. */
  private drawPowerTokens(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const t of engine.powerTokens) {
      const rgb = POWER_RGB[t.kind];
      const r = t.radius;
      // Reduce Motion: no bob or orbit spin; the token stays a still, readable badge.
      const bob = this.motionOff ? 0 : Math.sin(t.phase * 2.4) * 3;
      ctx.save();
      ctx.translate(t.x, t.y + bob);

      if (!this.lowFx) {
        // Halo (offscreen-cached radial sprite, same colours). It matches the collect glow.
        ctx.globalCompositeOperation = 'lighter';
        const haloR = r * POWER.haloScale;
        const halo = this.powerHalo(t.kind, rgb);
        ctx.drawImage(halo, -haloR, -haloR, haloR * 2, haloR * 2);
        ctx.globalCompositeOperation = 'source-over';

        // Rotating dashed orbit.
        ctx.strokeStyle = `rgba(${rgb},0.6)`;
        ctx.lineWidth = 2;
        ctx.setLineDash([r * 0.5, r * 0.4]);
        ctx.lineDashOffset = this.motionOff ? 0 : -t.phase * 24;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.4, 0, TAU);
        ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
      }

      // Dark disc so the shape reads on any backdrop.
      ctx.fillStyle = 'rgba(6,10,24,0.82)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},0.9)`;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.strokeStyle = this.rgbFill(rgb);
      ctx.fillStyle = this.rgbFill(rgb);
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
          ctx.font = this.fontFor(r * 0.86);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('x2', 0, r * 0.04);
          break;
        }
        case 'aegis': {
          // Shield outline with a plus sign: the second shield charge.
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
          // White core with a magenta ring.
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.34, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = this.rgbFill(rgb);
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
    return this.makeSprite(`p:${kind}${this.lowFx ? ':lf' : ''}`, (R + pad) * 2, (R + pad) * 2, (c) => {
      c.translate(R + pad, R + pad);

      if (!this.lowFx) {
        // Baked halo (cached radial sprite).
        const halo = glowCache.get('pickup-baked-halo', GLOW_PALETTE.gold, 128, (g, size) => {
          const half = size / 2;
          const grad = g.createRadialGradient(half, half, half * (0.4 / 2.3), half, half, half);
          grad.addColorStop(0, 'rgba(255,197,61,0.6)');
          grad.addColorStop(0.42, 'rgba(255,170,30,0.24)');
          grad.addColorStop(1, 'rgba(255,170,30,0)');
          g.fillStyle = grad;
          g.fillRect(0, 0, size, size);
        });
        c.drawImage(halo, -R * 2.3, -R * 2.3, R * 4.6, R * 4.6);

        // Tight gold glow behind the coin (cached radial sprite, replaces the blur).
        const glow = glowCache.get('pickup-glow', GLOW_PALETTE.gold, 64, (g, size) => {
          const half = size / 2;
          const grad = g.createRadialGradient(half, half, 0, half, half, half);
          grad.addColorStop(0, 'rgba(255,190,60,0.55)');
          grad.addColorStop(0.55, 'rgba(255,190,60,0.18)');
          grad.addColorStop(1, 'rgba(255,190,60,0)');
          g.fillStyle = grad;
          g.fillRect(0, 0, size, size);
        });
        c.drawImage(glow, -R * 1.5, -R * 1.5, R * 3, R * 3);
      }

      // Gold coin gradient (cached linear sprite).
      const gold = glowCache.get('pickup-gold', GLOW_PALETTE.gold, 64, (g, size) => {
        const grad = g.createLinearGradient(0, 0, 0, size);
        grad.addColorStop(0, '#fffbe6');
        grad.addColorStop(0.36, '#ffd166');
        grad.addColorStop(0.74, '#ffab1f');
        grad.addColorStop(1, '#d97706');
        g.fillStyle = grad;
        g.fillRect(0, 0, size, size);
      });

      if (kind === 'shield') {
        // Hexagon coin.
        c.save();
        hexPath(c, R * 0.96, 6, -Math.PI / 2);
        c.clip();
        c.drawImage(gold, -R, -R, R * 2, R * 2);
        c.restore();
        c.lineWidth = 2.4;
        c.strokeStyle = 'rgba(255,248,220,0.95)';
        c.lineJoin = 'round';
        hexPath(c, R * 0.96, 6, -Math.PI / 2);
        c.stroke();

        // Dark inset with a gold shield glyph.
        c.fillStyle = 'rgba(48,26,0,0.86)';
        hexPath(c, R * 0.66, 6, -Math.PI / 2);
        c.fill();
        c.fillStyle = '#ffd166';
        shieldPath(c, R * 0.44);
        c.fill();
        c.strokeStyle = 'rgba(255,250,225,0.9)';
        c.lineWidth = 1.4;
        c.lineJoin = 'round';
        c.stroke();
      } else {
        // Round star coin.
        c.save();
        c.beginPath();
        c.arc(0, 0, R * 0.92, 0, TAU);
        c.clip();
        c.drawImage(gold, -R, -R, R * 2, R * 2);
        c.restore();
        c.lineWidth = 2.4;
        c.strokeStyle = 'rgba(255,248,220,0.95)';
        c.beginPath();
        c.arc(0, 0, R * 0.92, 0, TAU);
        c.stroke();

        c.fillStyle = 'rgba(48,26,0,0.86)';
        c.beginPath();
        c.arc(0, 0, R * 0.64, 0, TAU);
        c.fill();

        c.fillStyle = '#ffd166';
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

  /** BOSS 05 BOUNCE CORE: static 28 px orbs, optional 24 px trail, clipped to the content box. */
  private drawBoss5(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (!engine.boss5Active || engine.boss5Orbs.length === 0) return;
    const W = engine.world.width;
    const H = WORLD_HEIGHT;
    ctx.save();
    // Never draw an orb outside the content edge.
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    const trailOn = !this.reducedMotion && !this.calm && !this.lowFx;
    for (const orb of engine.boss5Orbs) {
      if (trailOn) {
        const speed = Math.hypot(orb.vx, orb.vy) || 1;
        const tx = orb.x - (orb.vx / speed) * BOSS5.trailLength;
        const ty = orb.y - (orb.vy / speed) * BOSS5.trailLength;
        const trail = glowCache.get('trail:pink', GLOW_PALETTE.pink, 64, (c, size) => {
          const grad = c.createLinearGradient(0, 0, size, 0);
          grad.addColorStop(0, 'rgba(255,62,165,0)');
          grad.addColorStop(1, `rgba(255,62,165,${BOSS5.trailAlpha})`);
          c.fillStyle = grad;
          c.fillRect(0, 0, size, size);
        });
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(Math.atan2(orb.y - ty, orb.x - tx));
        ctx.drawImage(trail, 0, -orb.radius * 0.55, BOSS5.trailLength, orb.radius * 1.1);
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius, 0, TAU);
      ctx.fillStyle = BOSS5.orbFill;
      ctx.fill();
      ctx.lineWidth = BOSS5.orbOutline;
      ctx.strokeStyle = BOSS5.orbOutlineColor;
      ctx.stroke();
      this.drawHazardMarks(ctx, orb.x, orb.y, orb.radius * 2, orb.radius * 2, 'boss5Orb', BOSS5.orbFill, true);
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------------
  // Campaign mechanics
  // ------------------------------------------------------------------------

  private slabSprite(
    w: number,
    h: number,
    level: number,
    markType: HazardTypeId = 'wall',
    boss = false,
  ): HTMLCanvasElement {
    const ww = Math.max(8, Math.round(w));
    const hh = Math.max(8, Math.round(h));
    const warm = clamp(Math.round(level) - 1, 0, 5);
    const key = `${markType}:${ww}:${hh}:${warm}:${this.contrast ? 1 : 0}:${boss ? 1 : 0}:${this.lowFx ? 'lf' : 'std'}`;
    const cached = this.slabSprites.get(key);
    if (cached && cached.width > 0 && cached.height > 0) return cached;
    if (cached) this.slabSprites.delete(key);
    this.slabStub.w = ww;
    this.slabStub.h = hh;
    const sprite = this.obstacleSprite(this.slabStub, level, markType, boss);
    if (this.slabSprites.size >= MAX_SLAB_SPRITES) {
      const oldest = this.slabSprites.keys().next().value;
      if (oldest !== undefined) this.slabSprites.delete(oldest);
    }
    this.slabSprites.set(key, sprite);
    return sprite;
  }

  private drawWallRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    level: number,
    markType: HazardTypeId = 'wall',
    boss = false,
  ): void {
    if (w < 1) return;
    const sprite = this.slabSprite(Math.max(8, Math.round(w)), Math.max(8, Math.round(h)), level, markType, boss);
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

  /** BOSS 03 core ring: soft pulse in normal play, static under Calm Play / Reduce Motion. */
  private drawBoss3Core(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const info = engine.boss3Info;
    if (!info.active || info.coreAlpha <= 0) return;
    const cx = this.worldW / 2;
    const cy = 150;
    const still = this.reducedMotion || this.calm;
    const pulse = still ? 0 : Math.sin(engine.time * 4.2);
    const r = 27 * (1 + 0.055 * pulse);
    ctx.save();
    ctx.globalAlpha = info.coreAlpha;
    ctx.fillStyle = 'rgba(255,211,107,0.10)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = BOSS3.theme;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = BOSS3.theme;
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /**
   * BOSS 03 lock pillars and plain gates. Normal play slides them in from the top.
   * Reduce Motion draws a short static block above the plane (same width, no slide).
   * Mark outlines are static: no fade, no blink and no pulse.
   */
  private drawBoss3Hazards(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const hazards = engine.boss3Hazards;
    if (hazards.length === 0) return;
    const still = this.reducedMotion;
    const planeY = engine.player.y;
    for (const h of hazards) {
      if (still && h.resolved) continue;
      const top = still ? planeY - 110 - 36 : h.leadY - h.h;
      const height = still ? 36 : h.h;
      ctx.save();
      ctx.fillStyle = BOSS3.theme;
      ctx.strokeStyle = '#171233';
      ctx.lineWidth = 2;
      ctx.fillRect(h.blockX, top, h.blockWidth, height);
      if (h.blockWidth > 2 && height > 2) {
        ctx.strokeRect(h.blockX + 1, top + 1, h.blockWidth - 2, height - 2);
      }
      // Boss 3 lock and gate are the same gold block; the gate gets a double mark.
      this.drawHazardMarks(
        ctx,
        h.blockX + h.blockWidth / 2,
        top + height / 2,
        h.blockWidth,
        height,
        h.kind === 'lock' ? 'boss3Lock' : 'boss3Gate',
        BOSS3.theme,
        true,
      );
      if (!h.resolved) {
        if (h.kind === 'lock') {
          // 2 px outline marks the locked lane; static, never pulsing or blinking.
          const spanW = Math.max(1, h.lockRight - h.lockLeft);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = BOSS3.markColor;
          ctx.lineWidth = BOSS3.markLineWidth;
          ctx.strokeRect(h.lockLeft + 1, 1, Math.max(0, spanW - 2), engine.world.height - 2);
        } else {
          // Gate warning: cyan outline on the single block, no beam mark.
          ctx.globalAlpha = 1;
          ctx.strokeStyle = BOSS3.gateColor;
          ctx.lineWidth = BOSS3.markLineWidth;
          ctx.strokeRect(h.blockX + 1, top + 1, Math.max(0, h.blockWidth - 2), Math.max(0, height - 2));
        }
      }
      ctx.restore();
    }
  }

  /** BOSS 04 core ring: gentle pulse in normal play, static under Calm Play / Reduce Motion. */
  private drawBoss4Core(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const info = engine.boss4Info;
    if (!info.active || info.coreAlpha <= 0) return;
    const cx = this.worldW / 2;
    const cy = 150;
    const still = this.reducedMotion || this.calm;
    const pulse = still ? 0 : Math.sin(engine.time * 4.2);
    const r = 27 * (1 + 0.055 * pulse);
    ctx.save();
    ctx.globalAlpha = info.coreAlpha;
    ctx.fillStyle = 'rgba(56,224,123,0.10)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#38E07B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#38E07B';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** P3 side sweepers: slow solid bars, never drawn inside the open gap span. */
  private drawBoss4Sweepers(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const mode = this.boss60BarMode;
    for (const s of engine.boss4Sweepers) {
      const top = s.y - s.h / 2;
      // Reduce Motion holds each bar still at the middle of its side corridor.
      // Calm Play sweeps at 0.4x speed and half opacity. Hitboxes stay in the engine.
      let drawX = s.x;
      let alpha = 1;
      if (mode === 'rm') {
        drawX = (s.minX + s.maxX) / 2;
      } else if (mode === 'calm') {
        drawX = calmSweeperX(s, engine.time);
        alpha = BOSS60_CALM_BAR_ALPHA;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#FFB84D';
      ctx.strokeStyle = '#F4F1FF';
      ctx.lineWidth = 2;
      const x = drawX - s.w / 2;
      const r = Math.min(8, s.h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, top);
      ctx.lineTo(x + s.w - r, top);
      ctx.quadraticCurveTo(x + s.w, top, x + s.w, top + r);
      ctx.lineTo(x + s.w, top + s.h - r);
      ctx.quadraticCurveTo(x + s.w, top + s.h, x + s.w - r, top + s.h);
      ctx.lineTo(x + r, top + s.h);
      ctx.quadraticCurveTo(x, top + s.h, x, top + s.h - r);
      ctx.lineTo(x, top + r);
      ctx.quadraticCurveTo(x, top, x + r, top);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.drawHazardMarks(ctx, drawX, s.y, s.w, s.h, 'boss4Sweeper', '#FFB84D', true);
      ctx.restore();
    }
  }

  private drawWalls(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const W = engine.world.width;
    const H = WORLD_HEIGHT;
    const t = this.motionOff ? 0 : this.clock;
    const boss = engine.boss4Info.active;
    const bossWalls = boss || engine.boss5Active;
    const bossStill = boss && (this.reducedMotion || this.calm);
    const trailOn = boss && !bossStill && !this.lowFx;
    const barMode = boss ? this.boss60BarMode : 'normal';
    // A gate pair leaves a 1-frame gap at some group changes. In Reduce Motion
    // and Calm Play, hold the last gate for that frame so the bars do not blink.
    let heldGate: WallEntity | null = null;
    if (boss && barMode !== 'normal') {
      const walls = engine.mechs.walls;
      if (walls.length > 0) {
        this.boss60HeldGate = walls[walls.length - 1];
        this.boss60HeldAt = engine.time;
      } else if (
        !engine.boss4Info.clearing &&
        !engine.boss4Info.finished &&
        this.boss60HeldGate &&
        engine.time >= this.boss60HeldAt &&
        engine.time - this.boss60HeldAt <= 0.15
      ) {
        heldGate = this.boss60HeldGate;
      } else {
        this.boss60HeldGate = null;
        this.boss60HeldAt = -1;
      }
    } else {
      this.boss60HeldGate = null;
      this.boss60HeldAt = -1;
    }
    const wallsToDraw = heldGate ? [heldGate] : engine.mechs.walls;
    for (const w of wallsToDraw) {
      const isBossGate = boss && w.gauntlet;
      let top = w.y - w.h / 2;
      let gateAlpha = 1;
      if (isBossGate && barMode === 'rm') {
        // Reduce Motion: hold the gate bars still just above the player plane.
        top = engine.player.y - 110 - w.h;
      } else if (isBossGate && barMode === 'calm') {
        // Calm Play: compress the descent toward the player plane so the bars
        // move at 0.4x speed and stay visible, then draw them dimmer.
        const pivot = engine.player.y;
        const calmY = pivot + (w.y - pivot) * BOSS60_CALM_BAR_SPEED;
        top = calmY - w.h / 2;
        gateAlpha = BOSS60_CALM_BAR_ALPHA;
      }
      const segments = wallSegments(w, W);
      // BOSS 04 gates draw a short trail in normal play; off under Calm Play / Reduce Motion.
      if (trailOn && w.h === BOSS4.gateHeightPhone) {
        ctx.save();
        const trail = glowCache.get('gate:green', GLOW_PALETTE.green, 64, (c, size) => {
          const grad = c.createLinearGradient(0, 0, 0, size);
          grad.addColorStop(0, 'rgba(56,224,123,0)');
          grad.addColorStop(1, 'rgba(56,224,123,0.22)');
          c.fillStyle = grad;
          c.fillRect(0, 0, size, size);
        });
        for (const seg of segments) ctx.drawImage(trail, seg.x, top - 90, seg.w, 90);
        ctx.restore();
      }
      if (gateAlpha < 1) {
        ctx.save();
        ctx.globalAlpha = gateAlpha;
      }
      for (const seg of segments) {
        this.drawWallRect(ctx, seg.x, top, seg.w, w.h, engine.level, 'wall', bossWalls);
      }
      if (gateAlpha < 1) ctx.restore();
      // Gap markers.
      ctx.save();
      for (let gi = 0; gi < w.gaps.length; gi++) {
        const g = w.gaps[gi];
        const alpha = isBossGate && barMode === 'rm'
          ? 1
          : isBossGate && barMode === 'calm'
            ? BOSS60_CALM_BAR_ALPHA
            : clamp(1 - w.y / 1200, 0.25, 1);
        const half = g.width / 2;
        const closing = w.kind === 'CG' && w.closeIndex === gi;
        ctx.globalAlpha = alpha;
        if (g.width > 2) {
          ctx.strokeStyle = closing
            ? 'rgba(255,196,80,0.95)'
            : boss
              ? 'rgba(56,224,123,0.9)'
              : 'rgba(120,240,255,0.9)';
          ctx.lineWidth = 2.4;
          ctx.setLineDash(closing || w.kind === 'ST' ? DASH_7_5 : EMPTY_DASH);
          ctx.beginPath();
          ctx.moveTo(g.centre - half, top + 2);
          ctx.lineTo(g.centre - half, top + w.h - 2);
          ctx.moveTo(g.centre + half, top + 2);
          ctx.lineTo(g.centre + half, top + w.h - 2);
          ctx.stroke();
          ctx.setLineDash(EMPTY_DASH);
        }
        // Entry chevrons pointing at the safe gap.
        if (g.width > 8) {
          ctx.globalAlpha = alpha * 0.95;
          const bob = bossStill ? 0 : 4 * Math.sin(t * 6);
          this.chevronDown(
            ctx,
            g.centre,
            top - 16 - bob,
            9,
            closing ? 'rgba(255,196,80,0.95)' : boss ? 'rgba(56,224,123,0.95)' : 'rgba(120,240,255,0.95)',
          );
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
            ctx.font = this.fontFor(13);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('CLOSING', cx, w.y);
          } else if (!w.triggered) {
            ctx.globalAlpha = 0.7;
            ctx.strokeStyle = 'rgba(255,180,60,0.7)';
            ctx.lineWidth = 2;
            ctx.setLineDash(DASH_6_6);
            ctx.strokeRect(cx - close.width / 2, top, close.width, w.h);
            ctx.setLineDash(EMPTY_DASH);
          }
        }
      }
      // Mirror flip: ghost of the final layout and two curved arrows.
      if (w.kind === 'MF' && !w.flipped) {
        const ghostY = MECH.mirror.flipY;
        ctx.globalAlpha = 0.45 + 0.15 * Math.sin(t * 5);
        ctx.strokeStyle = 'rgba(120,240,255,0.95)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash(DASH_9_7);
        const gapWidth = w.gaps[0]?.width ?? 240;
        const cachedGhost = this.mirrorGhostCache.get(w);
        let ghostSegs: ReturnType<typeof wallSegments>;
        if (cachedGhost && cachedGhost.from === w.flipFrom && cachedGhost.width === gapWidth) {
          ghostSegs = cachedGhost.segs;
        } else {
          const finalGaps = w.flipFrom.map((c) => ({ centre: W - c, width: gapWidth }));
          ghostSegs = wallSegments({ gaps: finalGaps }, W);
          this.mirrorGhostCache.set(w, { from: w.flipFrom, width: gapWidth, segs: ghostSegs });
        }
        for (const seg of ghostSegs) ctx.strokeRect(seg.x, ghostY - w.h / 2, seg.w, w.h);
        ctx.setLineDash(EMPTY_DASH);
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
      ctx.setLineDash(DASH_6_8);
      ctx.beginPath();
      ctx.moveTo(b.x, top + b.h);
      ctx.lineTo(b.x, MECH.bouncer.bottom);
      ctx.stroke();
      ctx.setLineDash(EMPTY_DASH);
      ctx.strokeStyle = 'rgba(255,150,80,0.6)';
      ctx.beginPath();
      ctx.moveTo(b.x - b.w * 0.7, MECH.bouncer.bottom + 6);
      ctx.lineTo(b.x + b.w * 0.7, MECH.bouncer.bottom + 6);
      ctx.stroke();
      ctx.restore();
      this.blockStub.w = b.w;
      this.blockStub.h = b.h;
      const sprite = this.obstacleSprite(this.blockStub, engine.level, 'bouncer', false);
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
        ctx.setLineDash(DASH_7_5);
        const ghostW = MECH.splitter.childW;
        ctx.strokeRect(s.x - MECH.splitter.childOffset - ghostW / 2, top, ghostW, s.h);
        ctx.strokeRect(s.x + MECH.splitter.childOffset - ghostW / 2, top, ghostW, s.h);
        ctx.setLineDash(EMPTY_DASH);
        ctx.globalAlpha = 0.95;
        this.chevronDown(ctx, s.x, top - 16, 9, 'rgba(120,240,255,0.95)');
        ctx.restore();
      }
      const k = clamp(s.splitT, 0, 1);
      const eased = 1 - Math.pow(1 - k, 2);
      const offset = MECH.splitter.childOffset * eased;
      const segW = lerp(MECH.splitter.w, MECH.splitter.childW, eased);
      if (segW >= 1) {
        this.drawWallRect(ctx, s.x - offset - segW / 2, top, segW, s.h, engine.level, 'splitter', false);
        this.drawWallRect(ctx, s.x + offset - segW / 2, top, segW, s.h, engine.level, 'splitter', false);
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
        ctx.setLineDash(DASH_8_7);
        ctx.beginPath();
        ctx.moveTo(h.x, h.y + h.h / 2);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
      }
      // One-pulse lock ring when it locks x.
      if (h.locked) {
        const age = engine.time - h.lockedAt;
        if (!this.motionOff && age >= 0 && age < 0.5) {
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
      this.pillarStub.w = h.w;
      this.pillarStub.h = h.h;
      const sprite = this.obstacleSprite(this.pillarStub, engine.level, 'homing', false);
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
        const pulse = this.motionOff ? 0.55 : 0.55 + 0.25 * Math.sin(this.clock * 12);
        ctx.fillStyle = `rgba(255,180,50,${(0.12 + 0.08 * pulse).toFixed(3)})`;
        ctx.fillRect(colX, 0, MECH.laser.width, WORLD_HEIGHT);
        ctx.strokeStyle = 'rgba(255,200,80,0.95)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash(DASH_12_9);
        ctx.strokeRect(colX + 2, 0, MECH.laser.width - 4, WORLD_HEIGHT);
        ctx.setLineDash(EMPTY_DASH);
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
          ctx.globalAlpha = this.motionOff ? 0.5 : 0.5 + 0.4 * Math.sin(this.clock * 8 - i * 0.8);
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
        ctx.font = this.fontFor(20);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('LASER', colX + MECH.laser.width / 2, 170);
      } else {
        // Active beam.
        ctx.globalCompositeOperation = 'lighter';
        const beam = glowCache.get('laser:amber', GLOW_PALETTE.amber, 64, (c, size) => {
          const grad = c.createLinearGradient(0, 0, size, 0);
          grad.addColorStop(0, 'rgba(255,140,30,0)');
          grad.addColorStop(0.22, 'rgba(255,170,50,0.55)');
          grad.addColorStop(0.5, 'rgba(255,245,210,0.95)');
          grad.addColorStop(0.78, 'rgba(255,170,50,0.55)');
          grad.addColorStop(1, 'rgba(255,140,30,0)');
          c.fillStyle = grad;
          c.fillRect(0, 0, size, size);
        });
        ctx.drawImage(beam, l.x - half, 0, MECH.laser.width, WORLD_HEIGHT);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fillRect(l.x - 8, 0, 16, WORLD_HEIGHT);
        ctx.globalCompositeOperation = 'source-over';
        // Bright edge markers keep the beam easy to read.
        ctx.strokeStyle = 'rgba(255,200,80,0.95)';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(l.x - half + 2, 0, MECH.laser.width - 4, WORLD_HEIGHT);
        this.drawHazardMarks(ctx, l.x, WORLD_HEIGHT / 2, MECH.laser.width, WORLD_HEIGHT, 'laser', '#FFF5D2', false);
      }
      ctx.restore();
    }
  }

  private drawFans(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const f of engine.mechs.fans) {
      const active = f.state === 'active';
      ctx.save();
      // Safe-area boundary arcs at hub +- 340.
      const warnArc = this.motionOff ? 0.5 : 0.5 + 0.3 * Math.sin(this.clock * 7);
      ctx.strokeStyle = active ? 'rgba(255,170,60,0.7)' : `rgba(255,190,80,${warnArc.toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash(DASH_14_10);
      ctx.beginPath();
      ctx.arc(f.x, f.y, 340, Math.PI, TAU);
      ctx.stroke();
      ctx.setLineDash(EMPTY_DASH);
      // Steady ring at the hub.
      ctx.strokeStyle = 'rgba(255,220,140,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 34, 0, TAU);
      ctx.stroke();
      if (!active) {
        // Ghost fan.
        ctx.globalAlpha = this.motionOff ? 0.5 : 0.5 + 0.2 * Math.sin(this.clock * 6);
        ctx.strokeStyle = 'rgba(255,200,100,0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash(DASH_9_7);
        for (let i = 0; i < 3; i++) {
          const a = (i * TAU) / 3;
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(a);
          ctx.strokeRect(0, -MECH.fan.armW / 2, MECH.fan.armLen, MECH.fan.armW);
          ctx.restore();
        }
        ctx.setLineDash(EMPTY_DASH);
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
        const arm = glowCache.get('fan:arm', GLOW_PALETTE.amber, 64, (c, size) => {
          const grad = c.createLinearGradient(0, 0, size, 0);
          grad.addColorStop(0, 'rgba(255,220,140,0.95)');
          grad.addColorStop(1, 'rgba(255,90,60,0.95)');
          c.fillStyle = grad;
          c.fillRect(0, 0, size, size);
        });
        for (let i = 0; i < 3; i++) {
          const a = f.angle + (i * TAU) / 3;
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(a);
          ctx.save();
          roundRectPath(ctx, 10, -MECH.fan.armW / 2, MECH.fan.armLen - 10, MECH.fan.armW, 12);
          ctx.clip();
          ctx.drawImage(arm, 10, -MECH.fan.armW / 2, MECH.fan.armLen - 10, MECH.fan.armW);
          ctx.restore();
          ctx.strokeStyle = 'rgba(255,240,200,0.85)';
          ctx.lineWidth = 2;
          roundRectPath(ctx, 10, -MECH.fan.armW / 2, MECH.fan.armLen - 10, MECH.fan.armW, 12);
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
      ctx.globalAlpha = 1;
      this.drawHazardMarks(ctx, f.x, f.y, MECH.fan.armW, MECH.fan.armW, 'fan', '#FFB84D', false);
      ctx.restore();
    }
  }

  private drawZones(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const z of engine.mechs.zones) {
      const active = z.state === 'active';
      const left = z.x - z.width / 2;
      ctx.save();
      const alpha = active ? 0.16 : this.motionOff ? 0.08 : 0.08 + 0.04 * Math.sin(this.clock * 7);
      const lane = glowCache.get('zone:amber', GLOW_PALETTE.amber, 64, (c, size) => {
        const grad = c.createLinearGradient(0, 0, size, 0);
        grad.addColorStop(0, 'rgba(255,170,40,0)');
        grad.addColorStop(0.25, 'rgba(255,170,40,1)');
        grad.addColorStop(0.75, 'rgba(255,170,40,1)');
        grad.addColorStop(1, 'rgba(255,170,40,0)');
        c.fillStyle = grad;
        c.fillRect(0, 0, size, size);
      });
      ctx.globalAlpha = active ? 0.28 : alpha + 0.12;
      ctx.drawImage(lane, left, 0, z.width, WORLD_HEIGHT);
      ctx.globalAlpha = 1;
      // Steady border.
      ctx.strokeStyle = active ? 'rgba(255,200,80,0.95)' : 'rgba(255,200,80,0.75)';
      ctx.lineWidth = 3;
      ctx.setLineDash(active ? EMPTY_DASH : DASH_10_8);
      ctx.beginPath();
      ctx.moveTo(left, 0);
      ctx.lineTo(left, WORLD_HEIGHT);
      ctx.moveTo(left + z.width, 0);
      ctx.lineTo(left + z.width, WORLD_HEIGHT);
      ctx.stroke();
      ctx.setLineDash(EMPTY_DASH);
      // Amber chevrons moving up the lane.
      const shift = this.motionOff ? 0 : (this.clock * (active ? 150 : 60)) % 90;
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
        ctx.font = this.fontFor(18);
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
      const bob = this.motionOff ? 0 : Math.sin(q.phase * 3 + this.clock * 3.4) * 3;
      const pulse = this.motionOff ? 0.5 : 0.5 + 0.5 * Math.sin(this.clock * 5 + q.phase * 2);
      ctx.save();
      ctx.translate(q.x, q.y + bob);

      if (!this.lowFx) {
        // Pulsing halo (offscreen-cached radial sprite, pulse quantised to 5%).
        ctx.globalCompositeOperation = 'lighter';
        const haloR = r * (2.4 + pulse * 0.5);
        const pQ = Math.round(pulse * 20) / 20;
        const halo = this.pickupHalo(pQ);
        ctx.drawImage(halo, -haloR, -haloR, haloR * 2, haloR * 2);
        ctx.globalCompositeOperation = 'source-over';

        // Rotating dashed orbit.
        ctx.strokeStyle = `rgba(255,222,140,${(0.35 + 0.3 * pulse).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([r * 0.5, r * 0.42]);
        ctx.lineDashOffset = this.motionOff ? 0 : -this.clock * 26;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.48, 0, TAU);
        ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
      }

      const sprite = this.pickupSprite(q.kind);
      if (q.kind === 'bonus' && !this.motionOff) ctx.rotate(Math.sin(q.phase + this.clock * 2.4) * 0.3);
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
    const pulse = this.motionOff ? 0 : p.pulse;
    const r = p.radius * (1 + 0.28 * pulse);
    ctx.save();
    ctx.translate(p.x, p.y);
    // Ghost: the orb turns half transparent for 4 s.
    if (ghost) ctx.globalAlpha = 0.5;
    if (this.lowFx) {
      const sprite = this.ensureLowFxOrbSprite();
      if (sprite) {
        const half = LOW_FX_ORB_HALF * (r / PLAYER.radius);
        if (!(this.reducedMotion || this.calm) && p.tilt) {
          ctx.rotate(clamp(p.tilt * 0.22, -0.14, 0.14));
        }
        ctx.drawImage(sprite, -half, -half, half * 2, half * 2);
      } else {
        ctx.fillStyle = '#35F2FF';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    drawOrbArt(ctx, this.skin, time, r, p.tilt, pulse, {
      runTime,
      reducedMotion: this.reducedMotion || this.calm,
    });
    ctx.restore();
  }

  private drawShield(ctx: CanvasRenderingContext2D, p: PlayerView, remaining: number, time: number): void {
    const baseR = p.radius * (1 + 0.28 * (this.motionOff ? 0 : p.pulse));
    ctx.save();
    ctx.translate(p.x, p.y);
    drawShieldArt(ctx, this.skin, remaining, time, baseR, this.reducedMotion || this.calm);
    ctx.restore();
  }

  /** Combo orb trail: up to 6 nodes, alpha 0.22 (newest) to 0.06 (oldest). No trail with Reduce Motion. */
  private drawComboTrail(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (this.motionOff || this.lowFx || engine.comboTrail.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgb(53,242,255)';
    for (let i = engine.comboTrail.length - 1; i >= 0; i--) {
      const n = engine.comboTrail[i];
      ctx.globalAlpha = n.alpha;
      ctx.beginPath();
      ctx.arc(n.x, n.y, Math.max(4, 11 - i * 1.1), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** One-shot glows: local radial (shield) or whole-screen fill (bomb), capped at 0.18 and never pulsing. */
  private drawGlows(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (this.motionOff || this.lowFx || engine.glows.length === 0) return;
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
        const halo = this.glowHalo(g.rgb);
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
    const still = this.motionOff;
    for (const s of engine.starPops) {
      if (still) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = this.rgbFill(s.rgb);
        ctx.font = this.fontFor(s.size);
        ctx.fillText(s.text, s.x, s.y);
        continue;
      }
      const k = clamp(s.life / s.maxLife, 0, 1);
      const elapsed = 1 - k;
      const appear = clamp(elapsed / 0.08, 0, 1);
      const fade = clamp(k / 0.35, 0, 1);
      const alpha = appear * fade;
      if (alpha <= 0.004) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = this.rgbFill(s.rgb);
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
    const still = this.motionOff;
    for (const f of engine.floaters) {
      if (still) {
        // Static label: no rise, no pop scale and no fade.
        ctx.globalAlpha = 1;
        ctx.fillStyle = this.rgbFill(f.rgb);
        ctx.font = this.fontFor(f.size);
        ctx.fillText(f.text, f.x, f.y);
        continue;
      }
      const k = f.life / f.maxLife;
      const elapsed = 1 - k;
      const appear = clamp(elapsed / 0.14, 0, 1);
      const fade = clamp(k / 0.42, 0, 1);
      const alpha = appear * fade;
      if (alpha <= 0.004) continue;
      const pop = 1 + 0.22 * Math.max(0, 1 - elapsed / 0.22);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = this.rgbFill(f.rgb);
      ctx.font = this.fontFor(f.size * pop);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }
}

// --------------------------------------------------------------------------
// Path helpers
// --------------------------------------------------------------------------

/** Visual x for a BOSS 60 P3 side sweeper under Calm Play: 0.4x bounce speed. */
function calmSweeperX(
  s: { side: 'left' | 'right'; minX: number; maxX: number; speed: number; spawnTime: number },
  time: number,
): number {
  const range = s.maxX - s.minX;
  if (range <= 0.5) return s.minX;
  const period = range * 2;
  const dist = s.speed * BOSS60_CALM_BAR_SPEED * Math.max(0, time - s.spawnTime);
  const start = s.side === 'left' ? range : 0;
  const dir = s.side === 'left' ? -1 : 1;
  let m = (start + dir * dist) % period;
  if (m < 0) m += period;
  const u = m <= range ? m : period - m;
  return s.minX + u;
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
