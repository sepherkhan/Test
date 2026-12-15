/**
 * Game simulation: player, obstacles, pickups, collisions, difficulty and effects.
 * No DOM access and no rendering here — the engine only mutates its own state.
 */

import { COMBO, DIFFICULTY, FEEL, JUICE, PICKUP, PLAYER, POWER, SCORING, SHIELD, TUNING, WORLD_HEIGHT, comboTier } from './config';
import {
  CAMPAIGN_SCORING,
  FIELD_WIDTH,
  type GauntletDef,
  type GauntletSpawn,
  type LevelCode,
  type LevelDef,
  type MechanicCode,
} from './levels';
import { circleHitsRect, clamp, rand, smoothFactor, TAU } from './math';
import { MECH, MechSystem } from './mechanics';
import { quickMechName } from './quickMechanics';
import { ParticleSystem } from './particles';
import {
  Spawner,
  INFINITE_INTRO,
  INFINITE_POOL,
  buildInfiniteSchedule,
  deepTierFor,
  infiniteMultiplierFor,
  infiniteUnlockAt,
  intervalFor,
  levelFor,
  levelInfo,
  speedFor,
  type InfiniteSchedule,
} from './spawner';
import { getSkin, type SkinDef } from './skins';
import type {
  ComboTrailNode,
  ControlState,
  Floater,
  GameEvent,
  JuiceGlow,
  Obstacle,
  Pickup,
  ParticleShape,
  PickupKind,
  PlayerView,
  PowerKind,
  PowerSlot,
  PowerToken,
  StarPop,
} from './types';

type BoxTrailWord = NonNullable<SkinDef['box']>['trail'];

/** Trail words map to the existing particle shapes. Counts stay small and capped. */
const BOX_TRAIL_FX: Record<
  BoxTrailWord,
  { shape: ParticleShape; count: number; size: number; alpha: number; biasX?: number; biasY?: number }
> = {
  none: { shape: 'dot', count: 0, size: 0, alpha: 0 },
  dots: { shape: 'dot', count: 1, size: 2.2, alpha: 0.7 },
  fuzz: { shape: 'dot', count: 2, size: 3.4, alpha: 0.55 },
  thread: { shape: 'spark', count: 1, size: 2.2, alpha: 0.7 },
  dust: { shape: 'dot', count: 1, size: 1.8, alpha: 0.5 },
  crumbs: { shape: 'shard', count: 1, size: 2.6, alpha: 0.8 },
  glint: { shape: 'sparkle', count: 1, size: 3.2, alpha: 0.9 },
  bubbles: { shape: 'ring', count: 1, size: 2.8, alpha: 0.6 },
  drips: { shape: 'dot', count: 1, size: 2.4, alpha: 0.7, biasY: 80 },
  steam: { shape: 'dot', count: 1, size: 3.6, alpha: 0.35, biasY: -30 },
  wobble: { shape: 'dot', count: 1, size: 2.8, alpha: 0.65 },
  flutter: { shape: 'confetti', count: 1, size: 2.4, alpha: 0.8 },
  pixel: { shape: 'shard', count: 1, size: 2.8, alpha: 0.9 },
  spark: { shape: 'spark', count: 1, size: 2.4, alpha: 0.9 },
  snow: { shape: 'dot', count: 1, size: 2.6, alpha: 0.7, biasY: 40 },
  comet: { shape: 'spark', count: 2, size: 2.8, alpha: 0.8 },
  stars: { shape: 'sparkle', count: 1, size: 3.4, alpha: 0.9 },
  smoke: { shape: 'dot', count: 1, size: 4.2, alpha: 0.3, biasY: -20 },
  ribbon: { shape: 'spark', count: 2, size: 2.2, alpha: 0.7 },
  aurora: { shape: 'dot', count: 2, size: 3.2, alpha: 0.55 },
  flames: { shape: 'dot', count: 2, size: 3.2, alpha: 0.8, biasY: -50 },
  embers: { shape: 'sparkle', count: 1, size: 2.4, alpha: 0.85, biasY: -30 },
  bolts: { shape: 'spark', count: 1, size: 2.6, alpha: 0.9 },
  drops: { shape: 'dot', count: 1, size: 2.2, alpha: 0.7, biasY: 70 },
  feathers: { shape: 'confetti', count: 1, size: 2.8, alpha: 0.7, biasY: 30 },
};

export interface EngineOptions {
  onEvent?: (event: GameEvent) => void;
  reducedMotion?: boolean;
  /** Optional fixed Infinite seed (debug and tests). Bad or zero seeds are normalised. */
  infiniteSeed?: number;
}

export interface WorldLayout {
  width: number;
  height: number;
  /** Distance of the player's centre from the bottom edge, in world units. */
  bottomOffset: number;
}

/** Hard cap on floating labels, so a busy run cannot grow the list without limit. */
const MAX_FLOATERS = 24;

/** Fallback Infinite seed counter when Web Crypto is unavailable (no clock, no Math.random). */
let infiniteSeedFallback = 1;

/** Pick a new local Infinite run seed without Math.random or a clock. */
function pickInfiniteSeed(): number {
  try {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] >>> 0;
  } catch {
    const seed = infiniteSeedFallback >>> 0;
    infiniteSeedFallback = (infiniteSeedFallback + 1) >>> 0;
    if (infiniteSeedFallback === 0) infiniteSeedFallback = 1;
    return seed;
  }
}

const GOLD = ['255,197,61', '255,214,102', '255,243,196'];
const POWER_SLOTS: readonly PowerSlot[] = ['slow', 'ghost', 'magnet', 'double', 'freeze'];
const POWER_COLORS: Record<PowerKind, string> = {
  slow: '139,233,255',
  ghost: '184,136,255',
  magnet: '255,159,67',
  double: '168,255,96',
  freeze: '223,247,255',
  aegis: '45,226,166',
  bomb: '255,90,54',
};

export interface EngineJuiceSnapshot {
  freezeMs: number;
  shake: number;
  shakeMs: number;
  shakePeak: number;
  combo: number;
  comboTier: number;
  comboTierColor: string;
  comboIdleMs: number;
  trail: { x: number; y: number; alpha: number }[];
  starPops: { x: number; y: number; startAbove: number; rise: number; life: number; maxLife: number; text: string }[];
  glows: { kind: 'local' | 'screen'; x: number; y: number; rgb: string; peak: number; upMs: number; downMs: number; opacity: number }[];
  rings: { x: number; y: number; r: number; grow: number; life: number; maxLife: number; width: number; rgb: string }[];
  shards: number;
  sparks: number;
  particles: number;
  density: number;
  maxScreenGlow: number;
  flash: number;
  bombEvents: number;
  lastRing: { kind: string; r0: number; r1: number; life: number; width: number; rgb: string; static: boolean } | null;
  lastSparks: { kind: string; count: number; rgb: string } | null;
  lastGlow: { kind: string; peak: number; upMs: number; downMs: number; rgb: string } | null;
  lastShake: { amount: number; ms: number } | null;
  lastIcon: { kind: string } | null;
  lastFreeze: number | null;
}

/** Weighted pick for the next power token. */
function pickPowerKind(): PowerKind {
  const entries = Object.entries(POWER.weights) as Array<[PowerKind, number]>;
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let roll = Math.random() * total;
  for (const [kind, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return kind;
  }
  return 'slow';
}
const CODE_WEIGHTS: Record<LevelCode, number> = {
  SG: 18, PR: 16, WG: 10, FS: 7, CO: 6, ST: 5, DG: 6, DR: 5, DS: 5, CC: 5,
  MG: 9, BN: 8, LS: 5, SP: 8, GT: 0, CG: 8, HM: 6, FN: 4, MF: 5, SZ: 4,
};

const INFINITE_WALL_CODES = new Set<LevelCode>(['WG', 'DG', 'ST', 'DR', 'MG', 'CG', 'MF', 'FN', 'LS']);
const INFINITE_FAN_SAFE = new Set<LevelCode>(['SG', 'PR', 'BN', 'FS', 'SP']);
const INFINITE_CODE_BITS: Record<string, number> = {};
for (let i = 0; i < INFINITE_POOL.length; i++) INFINITE_CODE_BITS[INFINITE_POOL[i]] = 1 << i;

function weightedCode(codes: readonly LevelCode[]): LevelCode {
  let total = 0;
  for (const c of codes) total += CODE_WEIGHTS[c] ?? 1;
  let roll = Math.random() * total;
  for (const c of codes) {
    roll -= CODE_WEIGHTS[c] ?? 1;
    if (roll <= 0) return c;
  }
  return codes[codes.length - 1];
}


export class GameEngine {
  readonly particles = new ParticleSystem();
  readonly obstacles: Obstacle[] = [];
  readonly pickups: Pickup[] = [];
  readonly floaters: Floater[] = [];
  readonly starPops: StarPop[] = [];
  readonly glows: JuiceGlow[] = [];
  readonly comboTrail: ComboTrailNode[] = [];

  world = { width: 750, height: WORLD_HEIGHT };
  player: PlayerView & { radius: number } = {
    x: 375,
    y: 850,
    radius: PLAYER.radius,
    vx: 0,
    tilt: 0,
    pulse: 0,
    alive: true,
  };

  time = 0;
  score = 0;
  level = 1;
  shieldTime = 0;
  /** Extra shield charges left after the active shield timer ends (0 or 1). */
  shieldCharges = 0;
  mode: 'running' | 'dying' | 'won' = 'running';
  /** Infinite or campaign run. */
  runMode: 'infinite' | 'campaign' = 'infinite';
  /** Active campaign level definition (null in Infinite). */
  campaign: LevelDef | null = null;
  readonly mechs = new MechSystem();
  /** Last banner text (LASER INCOMING, FAN INCOMING, ...). */
  banner = '';
  /** Seed for the current Infinite late-game schedule (normalised 32-bit). */
  infiniteSeed = 0;
  /** Bitmask of the Infinite pool codes spawned in this run (debug and tests). */
  infinitePoolMask = 0;

  /** Run counters used for sparks and the debug snapshot. */
  smashes = 0;
  nearMisses = 0;
  milestones = 0;
  fevers = 0;
  nextMilestone: number = JUICE.milestoneEvery;
  /** Seconds of the 2x score fever window left (0 = no fever). */
  feverTime = 0;
  /** Invulnerability left after a shield smash. */
  graceTime = 0;
  /** Invulnerability left at run start and after resume. */
  mercyTime = 0;
  /** Active power-up timers in seconds (0 = off). Bomb and Aegis are instant and never stored. */
  powers: Record<PowerSlot, number> = { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 };
  /** Seconds before the other protective power may start. */
  protectLock = 0;
  /** Hazards passed through during the current Ghost activation (one count per hazard). */
  ghostPasses = 0;
  private ghostTouched = new Set<number>();
  private ghostMechTouched = new Set<number>();
  /** Combo presentation count, reset on an unshielded hit or 4 s idle. */
  combo = 0;
  lastNearMissTime = -99;
  private lastComboTime = -99;
  private trailSamples: { x: number; y: number }[] = [];
  /** Remaining simulation-only freeze in seconds (max 60 ms). */
  freezeTime = 0;
  private shakeLeft = 0;
  private shakeTotal = 0;
  private shakePeak = 0;
  private fxClock = 0;
  private glowTimes: number[] = [];
  bombEvents = 0;
  lastRing: EngineJuiceSnapshot['lastRing'] = null;
  lastSparks: EngineJuiceSnapshot['lastSparks'] = null;
  lastGlow: EngineJuiceSnapshot['lastGlow'] = null;
  lastShake: EngineJuiceSnapshot['lastShake'] = null;
  lastIcon: EngineJuiceSnapshot['lastIcon'] = null;
  lastFreeze: number | null = null;
  /** Power tokens on the field (never more than one). */
  readonly powerTokens: PowerToken[] = [];
  private invulnerable = false;

  // Campaign director state.
  private campaignSecond = 0;
  private starsTimer = 0;
  private streamQueue: Array<{ at: number; x: number; vx: number; speed: number }> = [];
  private prevGapCentre = 500;
  private lastMGAt = -99;
  private lastFanAt = -99;
  private fnUsed = 0;
  private mfUsed = 0;
  private szUsed = 0;
  private altGapMech: 'MG' | 'CG' = 'MG';
  private gauntletRun: {
    def: GauntletDef;
    start: number;
    fired: boolean[];
    wave: number;
    active: boolean;
    done: boolean;
    cleared: boolean;
    warned: boolean;
  } | null = null;
  private deepTier = -1;
  private infiniteSchedule: InfiniteSchedule | null = null;
  private infinitePhaseIndex = 0;
  private infiniteCursor = 0;
  private infiniteSurgeFired = 0;
  private infiniteSurgeDone = false;
  private infiniteIntroIndex = 0;
  private forcedInfiniteSeed: number | null = null;
  private nextObstacleId = 1_000_000;

  /** Screen shake magnitude in world units. */
  shake = 0;
  /** Flash strength 0..1 and its colour as "r, g, b". Kept very subtle. */
  flash = 0;
  flashRgb = '255,45,85';

  /** Timestamps of recent near misses, used to open a fever. */
  private nearMissTimes: number[] = [];
  private powerTimer: number = POWER.firstDelay;
  private nextPowerId = 1;
  private playerVx = 0;
  private bottomOffset: number = PLAYER.restOffset;
  private spawner = new Spawner();
  private spawnTimer = 0;
  private bonusTimer = 0;
  private shieldTimer = 0;
  private trailTimer = 0;
  private nextPickupId = 1;
  private skin: SkinDef = getSkin(null);
  private onEvent: (event: GameEvent) => void;
  private reducedMotion = false;

  constructor(options: EngineOptions = {}) {
    this.onEvent = options.onEvent ?? (() => undefined);
    this.reducedMotion = options.reducedMotion ?? false;
    this.forcedInfiniteSeed =
      typeof options.infiniteSeed === 'number' && Number.isFinite(options.infiniteSeed)
        ? options.infiniteSeed
        : null;
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    if (value) {
      this.freezeTime = 0;
      this.glows.length = 0;
      this.comboTrail.length = 0;
      this.trailSamples.length = 0;
    }
  }

  /** Pause the simulation for a short moment. Ignored with Reduce Motion. */
  freeze(ms: number): void {
    if (this.reducedMotion) return;
    const seconds = Math.min(60, Math.max(0, ms)) / 1000;
    if (seconds > this.freezeTime) {
      this.freezeTime = seconds;
      this.lastFreeze = ms;
    }
  }

  /** Drop any remaining freeze (used on pause, reset and state changes). */
  cancelFreeze(): void {
    this.freezeTime = 0;
  }

  /** Timed screen shake. Ignored with Reduce Motion (and scaled by the shake setting in the renderer). */
  shakeWith(amount: number, ms: number): void {
    if (this.reducedMotion) return;
    this.shakePeak = amount;
    this.shake = amount;
    this.shakeLeft = ms / 1000;
    this.shakeTotal = this.shakeLeft;
    this.lastShake = { amount, ms };
  }

  /** +1 combo for a star, near miss, pickup, shield block or bomb. */
  private bumpCombo(): void {
    this.combo++;
    this.lastComboTime = this.time;
  }

  /** One-shot glow: ease in, then ease out, capped at 0.18 and never pulsing. */
  private addGlow(kind: 'local' | 'screen', x: number, y: number, rgb: string, peakRaw: number, upMs: number, downMs: number): void {
    if (this.reducedMotion) return;
    this.glowTimes = this.glowTimes.filter((t) => this.fxClock - t <= 1);
    if (kind === 'screen') {
      if (this.glowTimes.length >= FEEL.maxScreenGlowsPerSecond) return;
      this.glowTimes.push(this.fxClock);
    }
    const peak = Math.min(FEEL.maxScreenGlow, Math.max(0, peakRaw));
    if (this.glows.length >= 8) this.glows.shift();
    this.glows.push({ kind, x, y, rgb, peak, up: upMs / 1000, down: downMs / 1000, age: 0 });
    this.lastGlow = { kind, peak, upMs, downMs, rgb };
  }

  private glowOpacity(g: JuiceGlow): number {
    if (g.age <= 0) return 0;
    if (g.age < g.up) {
      const t = clamp(g.age / Math.max(0.001, g.up), 0, 1);
      return g.peak * (t * t * (3 - 2 * t));
    }
    const t = clamp((g.age - g.up) / Math.max(0.001, g.down), 0, 1);
    return g.peak * (1 - t * t * (3 - 2 * t));
  }

  private updateGlows(dt: number): void {
    for (let i = this.glows.length - 1; i >= 0; i--) {
      const g = this.glows[i];
      g.age += dt;
      if (g.age >= g.up + g.down) this.glows.splice(i, 1);
    }
  }

  /** Add one rising star score number (capped at 6). */
  private addStarPop(x: number, y: number, text: string): void {
    const id = y - FEEL.starPopStartAbove;
    const life = FEEL.starPopMs / 1000;
    const rise = this.reducedMotion ? 0 : FEEL.starPopRise;
    if (this.starPops.length >= FEEL.starPopCap) this.starPops.shift();
    this.starPops.push({
      x,
      y: id,
      startAbove: FEEL.starPopStartAbove,
      rise,
      vy: -rise / life,
      text,
      rgb: '255,211,77',
      size: 34,
      life,
      maxLife: life,
    });
  }

  private updateStarPops(dt: number): void {
    for (let i = this.starPops.length - 1; i >= 0; i--) {
      const s = this.starPops[i];
      s.life -= dt;
      s.y += s.vy * dt;
      if (s.life <= 0) this.starPops.splice(i, 1);
    }
  }

  /** Add a juice ring. With Reduce Motion the ring is a static outline that fades in place. */
  private juiceRing(
    kind: string,
    x: number,
    y: number,
    r0: number,
    r1: number,
    ms: number,
    width: number,
    rgb: string,
    rmMs = ms,
  ): void {
    const isStatic = this.reducedMotion;
    const life = (isStatic ? rmMs : ms) / 1000;
    if (isStatic) this.particles.ring(x, y, r1, 0, life, width, rgb);
    else this.particles.ring(x, y, r0, (r1 - r0) / life, life, width, rgb);
    this.lastRing = { kind, r0, r1, life, width, rgb, static: isStatic };
  }

  private logSparks(kind: string, count: number, rgb: string): void {
    this.lastSparks = { kind, count, rgb };
  }

  /** Visual-only update: runs during freeze and while the orb is dying. */
  private updateVisuals(dt: number): void {
    this.fxClock += dt;
    // Keep the QA particle budget trim in gauntlet phases.
    const gauntletPhase = Boolean(this.gauntletRun && this.gauntletRun.active && !this.gauntletRun.done);
    this.particles.setDensity(gauntletPhase ? 0.7 : 1);
    this.particles.update(dt);
    this.updateFloaters(dt);
    this.updateStarPops(dt);
    this.updateGlows(dt);
    if (this.shakeTotal > 0) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt);
      if (this.shakeLeft <= 0) {
        this.shake = 0;
        this.shakeTotal = 0;
      } else {
        this.shake = this.shakePeak * (this.shakeLeft / this.shakeTotal);
      }
    } else {
      this.shake *= Math.exp(-9 * dt);
      if (this.shake < 0.05) this.shake = 0;
    }
    this.flash = Math.max(0, this.flash - dt * 4.2);
    const p = this.player;
    p.pulse *= Math.exp(-7 * dt);
    if (p.pulse < 0.005) p.pulse = 0;

    // Orb trail: 0-6 nodes, newest at 0.22 opacity down to 0.06. Never with Reduce Motion.
    if (this.reducedMotion || this.combo <= 0) {
      this.comboTrail.length = 0;
      this.trailSamples.length = 0;
    } else {
      this.trailSamples.unshift({ x: p.x, y: p.y });
      if (this.trailSamples.length > 24) this.trailSamples.length = 24;
      const count = Math.min(COMBO.maxTrailNodes, this.combo);
      for (let i = 0; i < count; i++) {
        const alpha =
          count <= 1
            ? COMBO.trailAlphaNear
            : COMBO.trailAlphaNear - (COMBO.trailAlphaNear - COMBO.trailAlphaFar) * (i / (count - 1));
        const sample = this.trailSamples[Math.min(this.trailSamples.length - 1, (i + 1) * 2)];
        const x = sample ? sample.x : p.x;
        const y = sample ? sample.y : p.y;
        const node = this.comboTrail[i];
        if (node) {
          node.x = x;
          node.y = y;
          node.alpha = alpha;
        } else {
          this.comboTrail.push({ x, y, alpha });
        }
      }
      this.comboTrail.length = count;
    }
  }

  /** Debug snapshot of the feel layer (deterministic values for checks). */
  get juiceState(): EngineJuiceSnapshot {
    const items = this.particles.items;
    return {
      freezeMs: Math.round(this.freezeTime * 1000),
      shake: Math.round(this.shake * 100) / 100,
      shakeMs: Math.round(this.shakeLeft * 1000),
      shakePeak: this.shakePeak,
      combo: this.combo,
      comboTier: comboTier(this.combo),
      comboTierColor: COMBO.tiers[Math.max(0, comboTier(this.combo) - 1)].color,
      comboIdleMs: this.combo > 0 ? Math.max(0, Math.round((COMBO.idleSeconds - (this.time - Math.max(this.lastComboTime, this.lastNearMissTime))) * 1000)) : 0,
      trail: this.comboTrail.map((n) => ({ x: n.x, y: n.y, alpha: Math.round(n.alpha * 1000) / 1000 })),
      starPops: this.starPops.map((s) => ({ x: s.x, y: s.y, startAbove: s.startAbove, rise: s.rise, life: s.life, maxLife: s.maxLife, text: s.text })),
      glows: this.glows.map((g) => ({ kind: g.kind, x: g.x, y: g.y, rgb: g.rgb, peak: g.peak, upMs: Math.round(g.up * 1000), downMs: Math.round(g.down * 1000), opacity: Math.round(this.glowOpacity(g) * 1000) / 1000 })),
      rings: items.filter((q) => q.shape === 'ring').map((q) => ({ x: q.x, y: q.y, r: q.size, grow: q.grow, life: q.life, maxLife: q.maxLife, width: q.width, rgb: q.rgb })),
      shards: items.filter((q) => q.shape === 'shard').length,
      sparks: items.filter((q) => q.shape === 'spark' || q.shape === 'dot' || q.shape === 'sparkle').length,
      particles: items.length,
      density: this.particles.density,
      maxScreenGlow: FEEL.maxScreenGlow,
      flash: this.flash,
      bombEvents: this.bombEvents,
      lastRing: this.lastRing ? { ...this.lastRing } : null,
      lastSparks: this.lastSparks ? { ...this.lastSparks } : null,
      lastGlow: this.lastGlow ? { ...this.lastGlow } : null,
      lastShake: this.lastShake ? { ...this.lastShake } : null,
      lastIcon: this.lastIcon ? { ...this.lastIcon } : null,
      lastFreeze: this.lastFreeze,
    };
  }

  /** Debug only: clear transient particles and FX logs before one event check. */
  debugClearFx(): void {
    this.particles.clear();
    this.floaters.length = 0;
    this.starPops.length = 0;
    this.glows.length = 0;
    this.freezeTime = 0;
    this.shake = 0;
    this.shakeLeft = 0;
    this.shakeTotal = 0;
    this.flash = 0;
    this.lastRing = null;
    this.lastSparks = null;
    this.lastGlow = null;
    this.lastShake = null;
    this.lastIcon = null;
    this.lastFreeze = null;
  }

  /** Debug only: set the combo count for chip/trail checks. */
  debugSetCombo(value: number): void {
    this.combo = Math.max(0, Math.min(999, Math.floor(value)));
    this.lastComboTime = this.time;
    this.lastNearMissTime = this.time;
    this.trailSamples.length = 0;
  }

  /** Change the orb look (colours of trail, death burst and spawn flourish). */
  setSkin(skin: SkinDef): void {
    this.skin = skin;
  }

  /** Start a fresh run in the given layout (campaignLevel = null starts Infinite). */
  reset(layout: WorldLayout, campaignLevel: LevelDef | null = null): void {
    this.world.width = layout.width;
    this.world.height = layout.height;
    this.bottomOffset = layout.bottomOffset;

    this.runMode = campaignLevel ? 'campaign' : 'infinite';
    this.campaign = campaignLevel;
    this.mechs.reset(layout.width);
    this.banner = '';
    this.streamQueue = [];
    this.prevGapCentre = layout.width / 2;
    this.campaignSecond = 0;
    this.starsTimer = CAMPAIGN_SCORING.starInterval;
    this.lastMGAt = -99;
    this.lastFanAt = -99;
    this.fnUsed = 0;
    this.mfUsed = 0;
    this.szUsed = 0;
    this.altGapMech = 'MG';
    this.deepTier = -1;
    this.nextObstacleId = 1_000_000;
    this.infiniteCursor = 0;
    this.infiniteSurgeFired = 0;
    this.infiniteSurgeDone = false;
    this.infiniteIntroIndex = 0;
    this.infinitePoolMask = 0;
    this.infinitePhaseIndex = 0;
    if (campaignLevel) {
      this.infiniteSchedule = null;
    } else {
      const picked = this.forcedInfiniteSeed !== null ? this.forcedInfiniteSeed : pickInfiniteSeed();
      this.infiniteSeed = Number.isFinite(picked) ? Math.floor(picked) >>> 0 : 0;
      this.infiniteSchedule = buildInfiniteSchedule(this.infiniteSeed);
    }
    this.gauntletRun = null;
    if (campaignLevel?.gauntlet) {
      const def = campaignLevel.gauntlet;
      this.gauntletRun = {
        def,
        start: def.start(campaignLevel.target),
        fired: def.entries.map(() => false),
        wave: 0,
        active: false,
        done: false,
        cleared: false,
        warned: false,
      };
    }

    this.obstacles.length = 0;
    this.pickups.length = 0;
    this.floaters.length = 0;
    this.starPops.length = 0;
    this.glows.length = 0;
    this.comboTrail.length = 0;
    this.trailSamples.length = 0;
    this.particles.clear();
    this.freezeTime = 0;
    this.shakeLeft = 0;
    this.shakeTotal = 0;
    this.shakePeak = 0;
    this.glowTimes = [];
    this.lastRing = null;
    this.lastSparks = null;
    this.lastGlow = null;
    this.lastShake = null;
    this.lastIcon = null;
    this.lastFreeze = null;
    this.spawner.reset();

    this.time = 0;
    this.score = 0;
    this.bombEvents = 0;
    this.level = campaignLevel ? campaignLevel.id : 1;
    this.shieldTime = 0;
    this.shieldCharges = 0;
    this.mode = 'running';
    this.invulnerable = false;
    this.shake = 0;
    this.flash = 0;
    this.playerVx = 0;
    this.nextPickupId = 1;

    this.smashes = 0;
    this.nearMisses = 0;
    this.milestones = 0;
    this.fevers = 0;
    this.nextMilestone = JUICE.milestoneEvery;
    this.feverTime = 0;
    this.graceTime = 0;
    this.mercyTime = PLAYER.mercy;
    this.nearMissTimes = [];
    this.powers = { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 };
    this.ghostPasses = 0;
    this.ghostTouched.clear();
    this.ghostMechTouched.clear();
    this.protectLock = 0;
    this.combo = 0;
    this.lastNearMissTime = -99;
    this.lastComboTime = -99;
    this.powerTokens.length = 0;
    this.powerTimer = campaignLevel ? CAMPAIGN_SCORING.tokenFirst : POWER.firstDelay;
    this.nextPowerId = 1;

    this.spawnTimer = campaignLevel ? (campaignLevel.opening ? 1.5 : 0.8) : TUNING.firstSpawnDelay;
    this.bonusTimer = campaignLevel ? CAMPAIGN_SCORING.starInterval : TUNING.firstBonusDelay;
    this.shieldTimer = TUNING.firstShieldDelay;
    this.trailTimer = 0;

    const p = this.player;
    p.x = layout.width / 2;
    p.y = layout.height - layout.bottomOffset;
    p.vx = 0;
    p.tilt = 0;
    p.pulse = 0;
    p.alive = true;

    // Spawn flourish in the skin's trail colours (skipped with reduced motion).
    if (this.reducedMotion) return;
    const trail = this.skin.trail;
    this.particles.ring(p.x, p.y, p.radius * 0.8, 300, 0.36, 7, trail[1]);
    this.particles.emit({
      count: 18,
      x: p.x,
      y: p.y,
      speedMin: 70,
      speedMax: 280,
      lifeMin: 0.2,
      lifeMax: 0.38,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: trail,
      drag: 2.6,
    });
  }

  /** Near misses counted inside the fever window (debug and tests). */
  get recentNearMissCount(): number {
    return this.nearMissTimes.length;
  }

  /** Short invulnerability after a resume, so the player is never hit on the first frame. */
  grantMercy(): void {
    this.mercyTime = Math.max(this.mercyTime, PLAYER.mercy);
  }

  /** Update the playfield after a resize or rotation, keeping everything on screen. */
  resize(width: number, height: number, bottomOffset: number): void {
    const oldWidth = this.world.width;
    const ratio = oldWidth > 0 ? width / oldWidth : 1;
    this.world.width = width;
    this.world.height = height;
    this.bottomOffset = bottomOffset;
    this.player.y = height - bottomOffset;
    if (ratio !== 1) {
      this.player.x *= ratio;
      for (const o of this.obstacles) o.x *= ratio;
      for (const q of this.pickups) q.x *= ratio;
      for (const f of this.floaters) f.x *= ratio;
      // Keep campaign mechanics aligned when the Infinite field rotates or resizes.
      this.mechs.fieldW = width;
      for (const w of this.mechs.walls) {
        for (const g of w.gaps) g.centre *= ratio;
        for (let i = 0; i < w.flipFrom.length; i++) w.flipFrom[i] *= ratio;
        w.moveMin *= ratio;
        w.moveMax *= ratio;
        w.x *= ratio;
      }
      for (const b of this.mechs.bouncers) b.x *= ratio;
      for (const s of this.mechs.splitters) s.x *= ratio;
      for (const h of this.mechs.homings) h.x *= ratio;
      for (const f of this.mechs.fans) f.x *= ratio;
      for (const z of this.mechs.zones) z.x *= ratio;
    } else {
      this.mechs.fieldW = width;
    }
  }

  update(dt: number, control: ControlState): void {
    this.updateVisuals(dt);
    // Freeze pauses the simulation only; particles, glows, shake and UI keep animating.
    if (this.freezeTime > 0) {
      this.freezeTime = Math.max(0, this.freezeTime - dt);
      return;
    }
    const p = this.player;

    if (this.mode === 'dying') {
      // Let hazards drift on while the explosion plays out.
      for (const o of this.obstacles) {
        o.y += o.vy * dt;
        o.phase += dt;
      }
      this.movePickups(dt);
      return;
    }

    const W = this.world.width;
    const H = this.world.height;
    this.time += dt;

    // Campaign: score per full second alive, then win on the target time.
    if (this.campaign) {
      this.updateCampaignScore();
      if (this.time >= this.campaign.target) {
        this.time = this.campaign.target;
        this.win();
        return;
      }
    }

    // Fever countdown. It always ends on its own.
    if (this.feverTime > 0) {
      this.feverTime -= dt;
      if (this.feverTime < 0) this.feverTime = 0;
    }
    if (this.graceTime > 0) {
      this.graceTime -= dt;
      if (this.graceTime < 0) this.graceTime = 0;
    }
    if (this.mercyTime > 0) {
      this.mercyTime -= dt;
      if (this.mercyTime < 0) this.mercyTime = 0;
    }

    // Power-up timers. A protective power locks the other one out for 2 s when it ends.
    for (const kind of POWER_SLOTS) {
      if (this.powers[kind] <= 0) continue;
      this.powers[kind] -= dt;
      if (this.powers[kind] <= 0) {
        this.powers[kind] = 0;
        if (kind === 'slow' || kind === 'ghost' || kind === 'freeze') this.protectLock = POWER.lockSeconds;
        this.onEvent({ type: 'power-end', kind });
      }
    }
    if (this.protectLock > 0) {
      this.protectLock -= dt;
      if (this.protectLock < 0) this.protectLock = 0;
    }
    // The combo resets after 4 s without a star, near miss, pickup, shield block or bomb.
    const comboRef = Math.max(this.lastComboTime, this.lastNearMissTime);
    if (this.combo > 0 && this.time - comboRef > COMBO.idleSeconds) this.combo = 0;

    // Infinite stage and multiplier (DEEP REDLINE adds +0.05 every 30 s after 240 s).
    if (!this.campaign) {
      const nextLevel = levelFor(this.time);
      if (nextLevel !== this.level) {
        this.level = nextLevel;
        const info = levelInfo(nextLevel);
        const mult = infiniteMultiplierFor(this.time);
        if (nextLevel >= 7) this.deepTier = deepTierFor(this.time);
        this.levelFx(info.name, mult);
        this.onEvent({ type: 'levelup', level: nextLevel, name: info.name, multiplier: mult });
      } else if (this.time >= DIFFICULTY.deepStart) {
        const tier = deepTierFor(this.time);
        if (tier !== this.deepTier) {
          this.deepTier = tier;
          const mult = infiniteMultiplierFor(this.time);
          this.levelFx('DEEP REDLINE', mult);
          this.onEvent({ type: 'levelup', level: 7, name: 'DEEP REDLINE', multiplier: mult });
        }
      }
      // Continuous survival score (doubled during a fever).
      this.score += (SCORING.baseRate + SCORING.ratePerLevel * (this.level - 1)) * dt * this.scoreMultiplier();
      this.checkMilestones();
    }

    // Shield countdown.
    if (this.shieldTime > 0) {
      this.shieldTime -= dt;
      if (this.shieldTime <= 0) {
        this.shieldTime = 0;
        if (this.shieldCharges > 0) {
          // Aegis second charge starts as soon as the first shield ends.
          this.shieldCharges--;
          this.shieldTime = SHIELD.duration;
          this.graceTime = Math.max(this.graceTime, PLAYER.smashGrace);
        } else {
          this.shieldExpiredFx();
          this.onEvent({ type: 'shield-end' });
        }
      }
    }

    // Player steering: one target, no inertia.
    const minX = p.radius + PLAYER.sidePadding;
    const maxX = W - p.radius - PLAYER.sidePadding;
    const prevX = p.x;
    if (control.dragTargetX !== null) {
      const target = clamp(control.dragTargetX, minX, maxX);
      if (control.snap) {
        // Grab, big jump or fast finger: land exactly on the target this frame.
        p.x = target;
      } else {
        p.x += (target - p.x) * (1 - Math.exp(-PLAYER.dragFollow * dt));
      }
    } else if (control.axis !== 0) {
      // Keys and pads steer at 900 units/s; the settings slider scales input speed only.
      const speedScale =
        typeof control.speedScale === 'number' && Number.isFinite(control.speedScale)
          ? clamp(control.speedScale, 0.6, 1.4)
          : 1;
      p.x += control.axis * PLAYER.padSpeed * speedScale * dt;
    }
    p.x = clamp(p.x, minX, maxX);
    const instantVx = (p.x - prevX) / Math.max(dt, 0.0001);
    this.playerVx += (instantVx - this.playerVx) * smoothFactor(14, dt);
    p.vx = this.playerVx;
    p.tilt = clamp(this.playerVx / 950, -1, 1);
    p.y = H - this.bottomOffset;

    // Engine trail.
    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer += PLAYER.trailInterval;
      this.emitTrail();
    }

    // Spawn hazards.
    if (this.campaign) {
      this.updateCampaignSpawns(dt, W);
    } else {
      if (this.time < DIFFICULTY.deepStart) {
        // Early Infinite keeps the gentle 0-240 s spawner and difficulty curve.
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const speed = speedFor(this.time);
          const result = this.spawner.next({
            width: W,
            height: H,
            time: this.time,
            level: this.level,
            speed,
            playerX: p.x,
            existing: this.obstacles,
          });
          const room = DIFFICULTY.maxHazards - this.obstacles.length;
          if (result.hazards.length > 0 && result.hazards.length <= room) {
            for (const o of result.hazards) this.obstacles.push(o);
            this.spawnTimer = result.interval;
          } else {
            this.spawnTimer = 0.16;
          }
        }
      } else {
        this.updateInfiniteDeep(dt, W);
      }

      // Power tokens: one at a time, first at 12 s, then every 20 to 26 s.
      this.powerTimer -= dt;
      if (this.powerTimer <= 0) {
        if (this.powerTokens.length === 0) {
          this.spawnPowerToken();
          this.powerTimer = rand(POWER.gapMin, POWER.gapMax);
        } else {
          this.powerTimer = 1;
        }
      }

      // Pickup schedule.
      this.bonusTimer -= dt;
      if (this.bonusTimer <= 0) {
        this.bonusTimer = rand(TUNING.bonusGapMin, TUNING.bonusGapMax);
        if (!this.pickups.some((q) => q.kind === 'bonus')) this.spawnPickup('bonus');
      }
      this.shieldTimer -= dt;
      if (this.shieldTimer <= 0) {
        this.shieldTimer = rand(TUNING.shieldGapMin, TUNING.shieldGapMax);
        if (!this.pickups.some((q) => q.kind === 'shield')) this.spawnPickup('shield');
      }
    }

    // FREEZE stops every hazard, mechanic timer and laser in place. Pickups and the orb still move.
    const frozen = this.powers.freeze > 0;
    if (!frozen) {
      this.mechs.update(dt, {
        playerX: p.x,
        playerY: p.y,
        slow: this.powers.slow > 0 ? POWER.slowFactor : 1,
        onBanner: (text) => this.emitBanner(text),
        reducedMotion: this.reducedMotion,
      });
      this.moveObstacles(dt);
    }
    this.movePickups(dt);
    this.cull();
    this.collide();
    if (this.player.alive) this.checkNearMisses();
  }

  /** Campaign uses m(L); Infinite adds Deep Redline tiers. Double Points and fever multiply the score. */
  private scoreMultiplier(): number {
    if (this.campaign) {
      const double = this.powers.double > 0 ? POWER.doubleMultiplier : 1;
      return this.campaign.multiplier * double;
    }
    const level = infiniteMultiplierFor(this.time);
    const double = this.powers.double > 0 ? POWER.doubleMultiplier : 1;
    const fever = this.feverTime > 0 ? JUICE.feverMultiplier : 1;
    return level * double * fever;
  }

  /** Level-up: a 0.35 s ring flash on the orb plus the level label. No spawn pause. */
  private levelFx(name: string, multiplier: number): void {
    const p = this.player;
    this.addFloater(
      this.world.width / 2,
      this.world.height * 0.34,
      `L${this.level} ${name} x${multiplier.toFixed(1)}`,
      40,
      '167,139,250',
      JUICE.levelFlash,
      -10,
    );
    if (this.reducedMotion) return;
    this.particles.ring(p.x, p.y, p.radius * 0.9, 260, JUICE.levelFlash, 6, '167,139,250');
  }

  /** Add score and fire a milestone for every 500-point mark that was crossed. */
  private addScore(points: number): void {
    this.score += points;
    this.checkMilestones();
  }

  /** Debug only: add base points through the normal multiplier path. */
  debugGain(base: number): void {
    this.addScore(base * this.scoreMultiplier());
  }

  /** Debug only: freeze the score and end the run now (tests the death-time commit). */
  debugKill(scoreRaw: number): void {
    if (this.mode !== 'running') return;
    this.score = Math.max(0, Number.isFinite(scoreRaw) ? Math.floor(scoreRaw) : 0);
    const p = this.player;
    this.dieFrom(p.x, p.y, 60, 60);
  }

  /** Debug only: toggle a test shield so checks do not end in a death. */
  debugGod(): void {
    this.invulnerable = !this.invulnerable;
  }

  /** Debug only: drop a star at an offset from the orb (to test Magnet). */
  debugStar(dx: number, dy: number): void {
    const p = this.player;
    this.pickups.push({
      id: 99999,
      kind: 'bonus',
      x: clamp(p.x + dx, 30, this.world.width - 30),
      y: clamp(p.y + dy, 30, this.world.height - 80),
      vy: 0,
      radius: 16,
      phase: 0,
    });
  }

  /** Debug only: send a block past the orb with a 35 unit gap (to test the combo). */
  debugNearMiss(): void {
    const p = this.player;
    this.obstacles.push({
      id: -9998,
      kind: 'block',
      x: p.x + 82,
      y: p.y - 80,
      w: 60,
      h: 60,
      vx: 0,
      vy: 320,
      phase: 0,
    });
  }

  /** Debug only: drop a block right on the orb (to test Ghost and shields). */
  debugBlockOnOrb(): void {
    const p = this.player;
    this.obstacles.push({ id: this.nextObstacleId--, kind: 'block', x: p.x, y: p.y, w: 90, h: 60, vx: 0, vy: 0, phase: 0 });
  }

  /** Debug only: force one mechanic to spawn now (campaign and Infinite). */
  debugForceMech(code: string): boolean {
    const W = this.world.width;
    const speed = this.campaign ? this.campaign.speed : speedFor(this.time);
    const px = this.player.x;
    switch (code) {
      case 'MG':
        this.mechs.spawnMG(clamp(px, 260, W - 260), this.campaign?.mgGap ?? 240, speed, {
          centre: clamp(px, 260, W - 260),
        });
        return true;
      case 'BN':
        this.mechs.spawnBN(clamp(px + 160, 80, W - 80), speed);
        return true;
      case 'LS':
        this.mechs.spawnLS('left', { warn: MECH.laser.warn, sweep: MECH.laser.crossing });
        this.emitBanner('LASER INCOMING');
        return true;
      case 'SP':
        this.mechs.spawnSP(clamp(px + 160, 140, W - 140), speed);
        return true;
      case 'CG': {
        const fixedCentre = clamp(px, 200, W - 200);
        let closeCentre = fixedCentre + 380;
        if (closeCentre > W - 150) closeCentre = fixedCentre - 380;
        this.mechs.spawnCG(fixedCentre, 280, closeCentre, 260, speed);
        return true;
      }
      case 'HM':
        this.mechs.spawnHM(clamp(px + 220, 60, W - 60), speed);
        return true;
      case 'FN':
        this.mechs.spawnFN(clamp(px, 360, Math.max(361, W - 360)));
        this.emitBanner('FAN INCOMING');
        return true;
      case 'MF': {
        const c = clamp(px, 200, W - 200);
        this.mechs.spawnMF([{ centre: c, width: 240 }], speed, MECH.mirror.preview, MECH.mirror.flipTime);
        this.emitBanner('MIRROR');
        return true;
      }
      case 'SZ':
        this.mechs.spawnSZ(clamp(px < W / 2 ? W - 200 : 200, 120, W - 120), MECH.zone.width);
        this.emitBanner('SPEED ZONE');
        return true;
      default:
        return false;
    }
  }

  private checkMilestones(): void {
    while (this.score >= this.nextMilestone) {
      const value = this.nextMilestone;
      this.nextMilestone += JUICE.milestoneEvery;
      this.milestones++;
      this.milestoneFx(value);
      this.onEvent({ type: 'milestone', value });
    }
  }

  /** "500!" text (400 ms) plus 12 short particles (300 ms). The game keeps running. */
  private milestoneFx(value: number): void {
    const cx = this.world.width / 2;
    const cy = this.world.height * 0.4;
    this.addFloater(cx, cy, `${value}!`, JUICE.milestoneTextSize, '255,243,196', JUICE.milestoneTextLife, -12);
    if (this.reducedMotion) return;
    this.particles.emit({
      count: JUICE.milestoneParticles,
      x: cx,
      y: cy,
      speedMin: 60,
      speedMax: 280,
      lifeMin: 0.18,
      lifeMax: JUICE.milestoneParticleLife,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: ['255,243,196', '255,214,102', '255,255,255'],
      shape: 'sparkle',
      drag: 2.6,
      alpha: 0.9,
    });
  }

  /** Award a near miss when a hazard slips past with a 25-45 unit gap to the player's hitbox. */
  private checkNearMisses(): void {
    // Campaign scoring is exactly the spec list: no near-miss bonus or fever.
    if (this.campaign) return;
    const p = this.player;
    const hitR = PLAYER.hitRadius;
    for (const o of this.obstacles) {
      if (o.nearMissed) continue;
      // Wait until the hazard's top edge has passed the bottom of the player's hitbox.
      if (o.y - o.h / 2 < p.y + hitR) continue;
      o.nearMissed = true;
      const left = o.x - o.w / 2;
      const right = o.x + o.w / 2;
      let gap = 0;
      if (p.x + hitR < left) gap = left - (p.x + hitR);
      else if (p.x - hitR > right) gap = p.x - hitR - right;
      if (gap < JUICE.nearMissGapMin || gap > JUICE.nearMissGapMax) continue;

      this.nearMisses++;
      this.bumpCombo();
      this.lastNearMissTime = this.time;
      // Ring at the closest midpoint between the orb hitbox and the hazard edge.
      let midX = clamp(p.x, left, right);
      const pr = PLAYER.hitRadius;
      if (p.x + pr < left) midX = (p.x + pr + left) / 2;
      else if (p.x - pr > right) midX = (p.x - pr + right) / 2;
      const midY = p.y;
      const nm = FEEL.nearMiss;
      this.juiceRing('near-miss', midX, midY, nm.r0, nm.r1, nm.ms, nm.width, nm.rgb, nm.rmMs);
      if (!this.reducedMotion) {
        this.particles.emit({
          count: FEEL.nearMissSparks,
          x: midX,
          y: midY,
          speedMin: 40,
          speedMax: 150,
          lifeMin: 0.14,
          lifeMax: 0.24,
          sizeMin: 1.8,
          sizeMax: 3.2,
          colors: ['53,242,255', '165,243,252'],
          shape: 'spark',
          drag: 3.2,
          alpha: 0.95,
        });
        this.logSparks('near-miss', FEEL.nearMissSparks, nm.rgb);
      }
      this.addScore(JUICE.nearMissBonus * this.scoreMultiplier());
      this.onEvent({ type: 'near-miss', combo: this.combo });
      this.registerNearMiss();
    }
  }

  /** 8 near misses inside 12 s open a 4 s 2x score window. */
  private registerNearMiss(): void {
    this.nearMissTimes.push(this.time);
    const cutoff = this.time - JUICE.feverWindow;
    while (this.nearMissTimes.length > 0 && this.nearMissTimes[0] < cutoff) this.nearMissTimes.shift();
    if (this.feverTime > 0) return;
    if (this.nearMissTimes.length < JUICE.feverNearMisses) return;
    this.feverTime = JUICE.feverDuration;
    this.nearMissTimes = [];
    this.fevers++;
    this.addFloater(this.world.width / 2, this.world.height * 0.52, 'FEVER x2', 42, '255,150,214', 0.38, -18);
    this.onEvent({ type: 'fever' });
  }

  // ------------------------------------------------------------------------
  // Campaign director: solo windows, random pool, gauntlets, caps and fairness
  // ------------------------------------------------------------------------

  /** Current gauntlet state (debug + 3-pip HUD). */
  get gauntletInfo(): {
    start: number;
    window: number;
    calm: number;
    wave: number;
    active: boolean;
    done: boolean;
    cleared: boolean;
    fired: number;
    entries: number;
    boss: string | null;
  } | null {
    const g = this.gauntletRun;
    if (!g) return null;
    return {
      start: g.start,
      window: g.def.window,
      calm: g.def.calm,
      wave: g.wave,
      active: g.active,
      done: g.done,
      cleared: g.cleared,
      fired: g.fired.filter(Boolean).length,
      entries: g.def.entries.length,
      boss: g.def.boss ?? null,
    };
  }

  private emitBanner(text: string): void {
    this.banner = text;
    this.onEvent({ type: 'banner', text });
  }

  private win(): void {
    if (this.mode !== 'running') return;
    this.mode = 'won';
    this.feverTime = 0;
    this.onEvent({ type: 'win' });
  }

  private updateCampaignScore(): void {
    const whole = Math.floor(this.time);
    while (this.campaignSecond < whole) {
      this.campaignSecond++;
      this.addScore(CAMPAIGN_SCORING.perSecond * this.scoreMultiplier());
    }
  }

  private availableRoom(): number {
    return DIFFICULTY.maxHazards - this.obstacles.length - this.mechs.hazardCost() - this.streamQueue.length;
  }

  private addCampaignBlock(
    x: number,
    speed: number,
    w = 64,
    h = 44,
    vx = 0,
    free = true,
    worldW: number = FIELD_WIDTH,
  ): void {
    const o: Obstacle = {
      id: this.nextObstacleId++,
      kind: 'block',
      x: clamp(x, w / 2 + 8, Math.max(w / 2 + 9, worldW - w / 2 - 8)),
      y: -h / 2 - 24,
      w,
      h,
      vx,
      vy: speed,
      phase: rand(0, TAU),
      free,
    };
    this.obstacles.push(o);
  }

  private freeBlock(x: number, speed: number, w = 64, h = 44, vx = 0, worldW: number = FIELD_WIDTH): void {
    this.addCampaignBlock(x, speed, w, h, vx, true, worldW);
  }

  private pickGapCentre(gap: number, min: number, max: number, L: LevelDef): number {
    const delta = 520 * L.interval;
    const lo = Math.max(gap / 2 + 30, min);
    const hi = Math.min(FIELD_WIDTH - gap / 2 - 30, max);
    const targetRaw = clamp(this.player.x + rand(-100, 100), lo, hi);
    const target = clamp(targetRaw, this.prevGapCentre - delta, this.prevGapCentre + delta);
    const out = clamp(target, lo, hi);
    this.prevGapCentre = out;
    return out;
  }

  private updateStreamQueue(_dt: number, _W: number, worldW: number = FIELD_WIDTH): void {
    while (this.streamQueue.length > 0 && this.streamQueue[0].at <= this.time) {
      const item = this.streamQueue.shift();
      if (!item) break;
      if (this.obstacles.length + this.mechs.hazardCost() >= DIFFICULTY.maxHazards) continue;
      this.freeBlock(item.x, item.speed, 64, 44, item.vx, worldW);
    }
  }

  private spawnPairAt(
    centre: number,
    gap: number,
    speed: number,
    _gauntlet: boolean,
    worldW: number = FIELD_WIDTH,
  ): void {
    const w = 88;
    const h = 48;
    const lo = gap / 2 + w + 8;
    const hi = Math.max(lo, worldW - gap / 2 - w - 8);
    const c = clamp(centre, lo, hi);
    this.addCampaignBlock(c - gap / 2 - w / 2, speed, w, h, 0, true, worldW);
    this.addCampaignBlock(c + gap / 2 + w / 2, speed, w, h, 0, true, worldW);
  }

  private spawnCorridor(centre: number, gap: number, blocks: number, speed: number, worldW: number = FIELD_WIDTH): void {
    const h = 46;
    const y = -h / 2 - 24;
    const left = Math.max(0, centre - gap / 2);
    const right = Math.min(worldW, centre + gap / 2);
    const leftBlocks = Math.max(1, Math.floor(blocks / 2));
    const rightBlocks = Math.max(1, blocks - leftBlocks);
    const addSide = (from: number, to: number, n: number) => {
      const width = to - from;
      if (width < 20) return;
      const bw = width / n;
      for (let i = 0; i < n; i++) {
        this.obstacles.push({
          id: this.nextObstacleId++,
          kind: 'block',
          x: from + bw * i + bw / 2,
          y,
          w: bw,
          h,
          vx: 0,
          vy: speed,
          phase: rand(0, TAU),
          free: false,
        });
      }
    };
    addSide(0, left, leftBlocks);
    addSide(right, worldW, rightBlocks);
  }

  private pickZoneX(): number {
    for (let i = 0; i < 10; i++) {
      const x = Math.random() < 0.5 ? rand(160, 340) : rand(660, 840);
      const clearFan = !this.mechs.fans.some((f) => Math.abs(x - f.x) <= MECH.fan.safe + MECH.zone.width / 2);
      if (clearFan) return x;
    }
    return 200;
  }

  private pickFreeX(_L: LevelDef, w: number): number {
    const half = w / 2 + 14;
    const fan = this.mechs.fanAt();
    const z = this.mechs.zones.find((zone) => zone.state === 'active' || zone.state === 'warn') ?? null;
    const l = this.mechs.lasers.find((laser) => laser.state === 'sweep') ?? null;
    let lo = half;
    let hi = FIELD_WIDTH - half;
    if (fan) {
      if (fan.x >= 500) hi = Math.min(hi, fan.x - 360 - half);
      else lo = Math.max(lo, fan.x + 360 + half);
    }
    if (l) {
      if (l.x >= 500) hi = Math.min(hi, l.x - 160 - half);
      else lo = Math.max(lo, l.x + 160 + half);
    }
    if (z) {
      if (z.x > 500) hi = Math.min(hi, z.x - 550 - half + 14);
      else lo = Math.max(lo, z.x + 550 + half - 14);
    }
    if (lo >= hi) {
      lo = half;
      hi = FIELD_WIDTH - half;
    }
    return rand(lo, hi);
  }

  private updateCampaignPickups(dt: number, allowTokens: boolean): void {
    // Gold stars spawn every 2.0 s.
    this.starsTimer -= dt;
    if (this.starsTimer <= 0) {
      this.starsTimer += CAMPAIGN_SCORING.starInterval;
      if (!this.pickups.some((q) => q.kind === 'bonus')) this.spawnPickup('bonus');
    }
    // Shields: first at 13 s, then every 15-22 s.
    this.shieldTimer -= dt;
    if (this.shieldTimer <= 0) {
      this.shieldTimer = rand(TUNING.shieldGapMin, TUNING.shieldGapMax);
      if (!this.pickups.some((q) => q.kind === 'shield')) this.spawnPickup('shield');
    }
    // Power tokens: first at 7 s, then every 11 s, random type. None during a gauntlet.
    if (allowTokens) {
      this.powerTimer -= dt;
      if (this.powerTimer <= 0) {
        if (this.powerTokens.length === 0) {
          this.spawnPowerToken();
          this.powerTimer = CAMPAIGN_SCORING.tokenGap;
        } else {
          this.powerTimer = 0.5;
        }
      }
    }
  }

  private updateCampaignSpawns(dt: number, W: number): void {
    const L = this.campaign;
    if (!L) return;
    this.updateStreamQueue(dt, W);

    const g = this.gauntletRun;
    // Long boss telegraph: a 3 s warning banner before a boss gauntlet starts.
    if (g && g.def.boss && !g.warned && !g.active && this.time >= g.start - 3 && this.time < g.start) {
      g.warned = true;
      this.emitBanner('BOSS INCOMING');
    }
    if (g && this.time >= g.start) {
      const rel = this.time - g.start;
      if (!g.active) {
        g.active = true;
        g.warned = true;
        // Clean slate for the scripted waves: random spawns stop and the field is cleared.
        this.obstacles.length = 0;
        this.powerTokens.length = 0;
        this.streamQueue.length = 0;
        this.mechs.clearAll();
        g.wave = 1;
        this.emitBanner(g.def.boss ? `BOSS: ${g.def.boss}` : 'GAUNTLET');
        this.onEvent({ type: 'gauntlet', wave: 1 });
      }
      if (!g.done && rel < g.def.window) {
        for (let i = 0; i < g.def.entries.length; i++) {
          if (g.fired[i]) continue;
          const e = g.def.entries[i];
          const lead = e.code === 'SZ' ? e.warn ?? MECH.zone.warn : 0;
          if (rel >= e.t - lead) {
            g.fired[i] = true;
            this.fireGauntletEntry(e, g.def.speed, L);
            if (e.wave > g.wave) {
              g.wave = e.wave;
              this.onEvent({ type: 'gauntlet', wave: g.wave });
            }
          }
        }
      }
      if (!g.done && rel >= g.def.window) {
        g.done = true;
        g.cleared = true;
        this.obstacles.length = 0;
        this.streamQueue.length = 0;
        this.mechs.clearGauntletField();
      }
      this.updateCampaignPickups(dt, false);
      return;
    }

    // Level 1 opening: first 10 s one SG every 1.4 s, centred x 350-650 (first one at 1.5 s).
    if (L.opening && this.time < 10) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.availableRoom() >= 1) {
        this.freeBlock(rand(350, 650), L.speed, 64, 44);
        this.spawnTimer = 1.4;
      }
      this.updateCampaignPickups(dt, true);
      return;
    }

    // Solo window for the new mechanic.
    if (L.solo && this.time < L.solo.duration) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const ok = this.spawnSolo(L, L.solo.code);
        this.spawnTimer = ok ? L.interval : 0.18;
      }
      this.updateCampaignPickups(dt, true);
      return;
    }

    // Regular random pool.
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const ok = this.spawnRandom(L);
      this.spawnTimer = ok ? L.interval : 0.16;
    }
    this.updateCampaignPickups(dt, true);
  }

  private fireGauntletEntry(e: GauntletSpawn, speed: number, _L: LevelDef): void {
    switch (e.code) {
      case 'MG':
        this.mechs.spawnMG(e.centre, e.gap, speed, {
          centre: e.centre,
          lateral: e.lateral,
          range: e.range,
          gauntlet: true,
        });
        break;
      case 'PR':
        this.spawnPairAt(e.centre, 280, speed, true);
        break;
      case 'LS':
        this.mechs.spawnLS(e.side, { warn: e.warn, sweep: e.sweep, gauntlet: true });
        this.emitBanner('LASER INCOMING');
        break;
      case 'SG':
        this.freeBlock(e.x, speed);
        break;
      case 'BN':
        this.mechs.spawnBN(e.x, speed, { gauntlet: true });
        break;
      case 'SP':
        this.mechs.spawnSP(e.centre, speed, { gauntlet: true });
        break;
      case 'WG':
        this.mechs.spawnWall('WG', [{ centre: e.centre, width: e.gap }], speed, { gauntlet: true });
        break;
      case 'CG':
        this.mechs.spawnCG(e.fixedCentre, e.fixedGap, e.closeCentre, e.closeGap, speed, { gauntlet: true });
        break;
      case 'FS':
        for (let i = 0; i < e.count; i++) {
          if (i === 0) this.freeBlock(e.lane, speed);
          else this.streamQueue.push({ at: this.time + e.spacing * i, x: e.lane, vx: 0, speed });
        }
        break;
      case 'DG':
        this.mechs.spawnWall(
          'DG',
          e.gaps.map((gap) => ({ centre: gap.centre, width: gap.gap })),
          speed,
          { gauntlet: true },
        );
        break;
      case 'MF':
        this.mechs.spawnMF(
          e.gaps.map((gap) => ({ centre: gap.centre, width: gap.gap })),
          speed,
          e.preview,
          e.flip,
          { gauntlet: true },
        );
        this.emitBanner('MIRROR');
        break;
      case 'SZ':
        this.mechs.spawnSZ(e.x, e.width, { warn: e.warn ?? MECH.zone.warn, active: e.duration, gauntlet: true });
        this.emitBanner('SPEED ZONE');
        break;
      case 'HM':
        this.mechs.spawnHM(680, speed, {
          speedScale: e.speedScale,
          maxLateral: e.maxLateral,
          lockY: e.lockY,
          gauntlet: true,
        });
        break;
    }
  }

  private spawnSolo(L: LevelDef, code: MechanicCode): boolean {
    const speed = L.speed;
    switch (code) {
      case 'MG': {
        if (this.availableRoom() < 1) return false;
        const gap = L.mgGap;
        const centre = this.pickGapCentre(gap, gap / 2 + 120, FIELD_WIDTH - gap / 2 - 120, L);
        this.mechs.spawnMG(centre, gap, speed, { centre });
        this.lastMGAt = this.time;
        return true;
      }
      case 'BN': {
        if (this.availableRoom() < 1 || this.mechs.bouncers.length >= 2) return false;
        this.mechs.spawnBN(rand(120, 880), speed);
        return true;
      }
      case 'SP': {
        if (this.availableRoom() < 2 || this.mechs.splitters.length >= 2) return false;
        this.mechs.spawnSP(this.pickGapCentre(150, 130, 870, L), speed);
        return true;
      }
      case 'CG': {
        if (this.availableRoom() < 1) return false;
        const fixedGap = 280;
        const closeGap = 260;
        const fixedCentre = this.pickGapCentre(fixedGap, 190, 810, L);
        let closeCentre = fixedCentre + (fixedGap + closeGap) / 2 + 100;
        if (closeCentre > FIELD_WIDTH - closeGap / 2 - 20) {
          closeCentre = fixedCentre - ((fixedGap + closeGap) / 2 + 100);
        }
        if (closeCentre < closeGap / 2 + 20 || closeCentre > FIELD_WIDTH - closeGap / 2 - 20) return false;
        this.mechs.spawnCG(fixedCentre, fixedGap, closeCentre, closeGap, speed);
        return true;
      }
      case 'LS': {
        let ok = false;
        if (
          this.mechs.lasers.length === 0 &&
          this.mechs.laserCooldown <= 0 &&
          this.mechs.walls.length === 0 &&
          !this.mechs.fanBusy()
        ) {
          this.mechs.spawnLS(Math.random() < 0.5 ? 'left' : 'right', {
            warn: MECH.laser.warn,
            sweep: MECH.laser.crossing,
          });
          this.emitBanner('LASER INCOMING');
          ok = true;
        }
        // SG filler.
        if (this.availableRoom() >= 1) this.freeBlock(this.pickFreeX(L, 64), speed);
        return ok;
      }
      case 'HM': {
        if (this.availableRoom() < 1 || this.mechs.homings.length >= 1) return false;
        this.mechs.spawnHM(clamp(this.player.x + rand(-220, 220), 60, 940), speed);
        return true;
      }
      case 'FN': {
        if (
          this.mechs.fans.length === 0 &&
          this.time - this.lastFanAt >= 6 &&
          this.mechs.lasers.length === 0 &&
          this.mechs.zones.length === 0
        ) {
          this.lastFanAt = this.time;
          this.fnUsed++;
          this.mechs.spawnFN(rand(MECH.fan.hubMin, MECH.fan.hubMax));
          this.emitBanner('FAN INCOMING');
          return true;
        }
        return false;
      }
      case 'MF': {
        if (this.availableRoom() < 1) return false;
        this.spawnMirrorWall(L, speed, MECH.mirror.preview, MECH.mirror.flipTime);
        return true;
      }
      case 'SZ': {
        if (this.mechs.zones.length === 0) {
          this.szUsed++;
          const x = Math.random() < 0.5 ? rand(160, 340) : rand(660, 840);
          this.mechs.spawnSZ(x, MECH.zone.width);
          this.emitBanner('SPEED ZONE');
        }
        const z = this.mechs.zones[0];
        if (z && this.availableRoom() >= 1) {
          // At least one hazard at least 500 units outside the zone; alternate with one inside.
          const outside = z.x > 500 ? rand(80, Math.max(90, z.x - 540)) : rand(Math.min(910, z.x + 540), 920);
          const x = Math.random() < 0.5 ? outside : z.x;
          this.freeBlock(x, speed, 64, 44);
        }
        return true;
      }
      default:
        return false;
    }
  }

  private spawnMirrorWall(L: LevelDef, speed: number, preview: number, flipDur: number): void {
    let gaps: Array<{ centre: number; width: number }>;
    const useDouble = Math.random() < 0.5;
    if (useDouble) {
      const gap = 230;
      const c1 = this.pickGapCentre(gap, 200, 800, L);
      const c2 = c1 + 320 <= FIELD_WIDTH - gap / 2 - 20 ? c1 + 320 : c1 - 320;
      if (c2 < gap / 2 + 20) gaps = [{ centre: c1, width: 280 }];
      else gaps = [{ centre: c1, width: gap }, { centre: c2, width: gap }];
    } else {
      gaps = [{ centre: this.pickGapCentre(280, 300, 700, L), width: 280 }];
    }
    const canFlip = this.mechs.mirrorCooldown <= 0;
    if (canFlip) {
      this.mfUsed++;
      this.mechs.mirrorCooldown = MECH.mirror.cooldown;
      this.mechs.spawnMF(gaps, speed, Math.max(preview, MECH.mirror.preview), flipDur);
      this.emitBanner('MIRROR');
    } else {
      this.mechs.spawnWall(gaps.length > 1 ? 'DG' : 'WG', gaps, speed);
    }
  }

  private candidateCodes(L: LevelDef): LevelCode[] {
    const out: LevelCode[] = [];
    const fan = this.mechs.fanBusy();
    const inFanLanes = L.id >= 22 && fan;
    const fanSafe: readonly LevelCode[] = ['SG', 'PR', 'BN', 'FS', 'SP'];
    const sz = this.mechs.zones.length > 0;
    const ls = this.mechs.lasers.length > 0;
    const wallCodes: readonly LevelCode[] = ['WG', 'DG', 'ST', 'DR', 'MG', 'CG', 'MF', 'FN', 'LS'];
    for (const raw of L.allowed) {
      const code = raw;
      if (code === 'GT') continue;
      if (L.id === 2 && code === 'SG') continue;
      if (L.id === 13) {
        if (code === 'MG' && this.altGapMech !== 'MG') continue;
        if (code === 'CG' && this.altGapMech !== 'CG') continue;
      }
      if (L.id === 27 && code === 'SG') continue;
      if (inFanLanes && !fanSafe.includes(code)) continue;
      if (ls && !(code === 'SG' || code === 'PR')) continue;
      if (sz && wallCodes.includes(code)) continue;
      if (
        fan &&
        (code === 'FN' || code === 'LS' || code === 'MG' || code === 'CG' || code === 'MF' ||
          code === 'WG' || code === 'DG' || code === 'ST' || code === 'DR')
      ) {
        continue;
      }
      if (code === 'BN' && this.mechs.bouncers.length >= 2) continue;
      if (code === 'SP' && this.mechs.splitters.length >= 2) continue;
      if (code === 'HM' && (this.mechs.homings.length >= 1 || fan || ls)) continue;
      if (
        code === 'LS' &&
        (ls || this.mechs.laserCooldown > 0 || this.mechs.walls.length > 0 || fan || sz)
      ) {
        continue;
      }
      if (code === 'MG' && (this.time - this.lastMGAt < 1.2 || ls || fan)) continue;
      if (code === 'CG' && (ls || fan)) continue;
      if (code === 'FN' && (fan || ls || sz || (L.id === 26 && this.fnUsed >= 1))) continue;
      if (code === 'SZ' && (sz || fan || (L.id === 26 && this.szUsed >= 1))) continue;
      if (code === 'MF' && (ls || fan || (L.id === 26 && this.mfUsed >= 1))) continue;
      out.push(code);
    }
    return out;
  }

  private spawnRandom(L: LevelDef): boolean {
    const codes = this.candidateCodes(L);
    if (codes.length === 0) return false;
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = weightedCode(codes);
      if (this.spawnCode(L, code)) return true;
    }
    if (codes.includes('SG') && this.availableRoom() >= 1) {
      this.freeBlock(this.pickFreeX(L, 64), L.speed, 64, 44);
      return true;
    }
    if (codes.includes('PR') && this.availableRoom() >= 2) {
      this.spawnPairAt(this.pickGapCentre(280, 240, 760, L), 280, L.speed, false);
      return true;
    }
    return false;
  }

  private spawnCode(L: LevelDef, code: LevelCode): boolean {
    const speed = L.speed;
    const z = this.mechs.zones.find((zone) => zone.state === 'active') ?? null;
    switch (code) {
      case 'SG': {
        if (this.availableRoom() < 1) return false;
        const inside = z !== null && Math.random() < 0.4;
        const x = inside && z ? z.x : this.pickFreeX(L, 64);
        this.freeBlock(x, speed, 64, 44);
        return true;
      }
      case 'PR': {
        if (this.availableRoom() < 2) return false;
        const gap = L.id === 2 ? 320 : 280;
        let centre = this.pickGapCentre(gap, gap / 2 + 100, FIELD_WIDTH - gap / 2 - 100, L);
        const l = this.mechs.lasers[0];
        if (l && Math.abs(centre - l.x) < 160) {
          centre = clamp(l.x + (l.x > 500 ? -180 : 180), gap / 2 + 100, FIELD_WIDTH - gap / 2 - 100);
        }
        this.prevGapCentre = centre;
        this.spawnPairAt(centre, gap, speed, false);
        return true;
      }
      case 'WG': {
        if (this.availableRoom() < 1) return false;
        const gap = L.wallGap;
        const centre = this.pickGapCentre(gap, gap / 2 + 40, FIELD_WIDTH - gap / 2 - 40, L);
        this.mechs.spawnWall('WG', [{ centre, width: gap }], speed);
        return true;
      }
      case 'ST': {
        if (this.availableRoom() < 1) return false;
        const centre = this.pickGapCentre(300, 200, 800, L);
        this.mechs.spawnST(centre, speed, 300);
        return true;
      }
      case 'DG': {
        if (this.availableRoom() < 1) return false;
        const gap = 230;
        const c1 = this.pickGapCentre(gap, gap / 2 + 30, FIELD_WIDTH - gap / 2 - 30, L);
        const c2 = c1 <= 500 ? c1 + 320 : c1 - 320;
        if (c2 < gap / 2 + 20 || c2 > FIELD_WIDTH - gap / 2 - 20) return false;
        this.mechs.spawnWall(
          'DG',
          [{ centre: Math.min(c1, c2), width: gap }, { centre: Math.max(c1, c2), width: gap }],
          speed,
        );
        return true;
      }
      case 'DR': {
        if (this.availableRoom() < 1) return false;
        const centre = clamp(this.pickGapCentre(280, 250, 750, L), 250, 750);
        this.mechs.spawnDR(centre, 280, speed);
        return true;
      }
      case 'FS':
      case 'DS': {
        const count = code === 'DS' ? 5 : 4;
        const spacing = code === 'DS' ? 0.3 : 0.32;
        if (this.availableRoom() < count) return false;
        const x = this.pickFreeX(L, 64);
        const vx = code === 'DS' ? (x <= 500 ? 90 : -90) : 0;
        this.freeBlock(x, speed, 64, 44, vx);
        for (let i = 1; i < count; i++) this.streamQueue.push({ at: this.time + spacing * i, x, vx, speed });
        return true;
      }
      case 'CO':
      case 'CC': {
        if (this.availableRoom() < 4) return false;
        const centre = this.pickGapCentre(240, 150, FIELD_WIDTH - 150, L);
        this.spawnCorridor(centre, 240, 4, speed);
        return true;
      }
      case 'MG': {
        if (this.availableRoom() < 1 || this.time - this.lastMGAt < 1.2) return false;
        const gap = L.mgGap;
        const centre = this.pickGapCentre(gap, gap / 2 + 120, FIELD_WIDTH - gap / 2 - 120, L);
        this.mechs.spawnMG(centre, gap, speed, { centre });
        this.lastMGAt = this.time;
        if (L.id === 13) this.altGapMech = 'CG';
        return true;
      }
      case 'BN': {
        if (this.availableRoom() < 1 || this.mechs.bouncers.length >= 2) return false;
        this.mechs.spawnBN(this.pickFreeX(L, 70), speed);
        return true;
      }
      case 'LS': {
        if (this.availableRoom() < 1) return false;
        if (this.mechs.lasers.length > 0 || this.mechs.laserCooldown > 0) return false;
        if (this.mechs.walls.length > 0 || this.mechs.fanBusy()) return false;
        this.mechs.spawnLS(Math.random() < 0.5 ? 'left' : 'right', {
          warn: MECH.laser.warn,
          sweep: MECH.laser.crossing,
        });
        this.emitBanner('LASER INCOMING');
        return true;
      }
      case 'SP': {
        if (this.availableRoom() < 2 || this.mechs.splitters.length >= 2) return false;
        this.mechs.spawnSP(this.pickGapCentre(150, 130, 870, L), speed);
        return true;
      }
      case 'CG': {
        if (this.availableRoom() < 1) return false;
        const fixedGap = 280;
        const closeGap = 260;
        const fixedCentre = this.pickGapCentre(fixedGap, 190, 810, L);
        let closeCentre = fixedCentre + (fixedGap + closeGap) / 2 + 100;
        if (closeCentre > FIELD_WIDTH - closeGap / 2 - 20) {
          closeCentre = fixedCentre - ((fixedGap + closeGap) / 2 + 100);
        }
        if (closeCentre < closeGap / 2 + 20 || closeCentre > FIELD_WIDTH - closeGap / 2 - 20) return false;
        this.mechs.spawnCG(fixedCentre, fixedGap, closeCentre, closeGap, speed);
        if (L.id === 13) this.altGapMech = 'MG';
        return true;
      }
      case 'HM': {
        if (this.availableRoom() < 1 || this.mechs.homings.length >= 1) return false;
        if (this.mechs.lasers.length > 0 && L.id < 17) return false;
        let x = clamp(this.player.x + rand(-260, 260), 60, FIELD_WIDTH - 60);
        const l = this.mechs.lasers[0];
        if (l && Math.abs(x - l.x) < 200) {
          x = clamp(l.x + (l.x > 500 ? -220 : 220), 60, FIELD_WIDTH - 60);
        }
        this.mechs.spawnHM(x, speed);
        return true;
      }
      case 'FN': {
        if (L.id === 26 && this.fnUsed >= 1) return false;
        if (this.availableRoom() < 1 || this.mechs.fans.length > 0 || this.mechs.fanClear > 0) return false;
        if (
          this.mechs.lasers.length > 0 ||
          this.mechs.zones.length > 0 ||
          this.mechs.walls.length > 0
        ) {
          return false;
        }
        if (this.time - this.lastFanAt < 1.5) return false;
        this.lastFanAt = this.time;
        this.fnUsed++;
        this.mechs.spawnFN(rand(MECH.fan.hubMin, MECH.fan.hubMax));
        this.emitBanner('FAN INCOMING');
        return true;
      }
      case 'MF': {
        if (this.availableRoom() < 1) return false;
        if (this.mechs.lasers.length > 0 || this.mechs.fans.length > 0) return false;
        if (L.id === 26 && this.mfUsed >= 1) return false;
        this.spawnMirrorWall(L, speed, MECH.mirror.preview, MECH.mirror.flipTime);
        return true;
      }
      case 'SZ': {
        if (L.id === 26 && this.szUsed >= 1) return false;
        if (
          this.availableRoom() < 1 ||
          this.mechs.zones.length > 0 ||
          this.mechs.fans.length > 0
        ) {
          return false;
        }
        this.szUsed++;
        this.mechs.spawnSZ(this.pickZoneX(), MECH.zone.width);
        this.emitBanner('SPEED ZONE');
        return true;
      }
      case 'GT':
        return false;
    }
  }

  // ------------------------------------------------------------------------
  // Infinite DEEP REDLINE director: seeded full-pool rotation and surge pressure
  // ------------------------------------------------------------------------

  /** Keep the precomputed schedule long enough for very long Infinite runs. */
  /** Reused presentation-only Infinite HUD object (no per-frame allocation). */
  private readonly infiniteHudState: {
    phaseName: string;
    phaseKind: 'warmup' | 'mix' | 'pressure' | 'surge';
    surge: boolean;
    surgeRemaining: number;
    mechanic: string | null;
  } = { phaseName: '', phaseKind: 'warmup', surge: false, surgeRemaining: 0, mechanic: null };

  /** Presentation-only Infinite HUD info: current mix phase and active mechanic name. */
  get infiniteHud(): {
    phaseName: string;
    phaseKind: 'warmup' | 'mix' | 'pressure' | 'surge';
    surge: boolean;
    surgeRemaining: number;
    mechanic: string | null;
  } | null {
    if (this.runMode !== 'infinite' || !this.infiniteSchedule) return null;
    const phase = this.infiniteSchedule.phases[this.infinitePhaseIndex];
    if (!phase) return null;
    const surge = phase.kind === 'surge';
    const out = this.infiniteHudState;
    out.phaseName = phase.name;
    out.phaseKind = phase.kind;
    out.surge = surge;
    out.surgeRemaining = surge
      ? Math.max(0, phase.start + this.infiniteSchedule.surgeWindow - this.time)
      : 0;
    out.mechanic = this.infiniteMechanicName();
    return out;
  }

  /** Name of the most urgent live campaign mechanic in Infinite (null when none). */
  private infiniteMechanicName(): string | null {
    const m = this.mechs;
    if (m.lasers.length > 0) return quickMechName('LS');
    if (m.fans.length > 0) return quickMechName('FN');
    if (m.zones.length > 0) return quickMechName('SZ');
    for (let i = m.walls.length - 1; i >= 0; i--) {
      const w = m.walls[i];
      if (w && (w.kind === 'WG' || w.kind === 'DG' || w.kind === 'DR' || w.kind === 'ST' || w.kind === 'MG' || w.kind === 'CG' || w.kind === 'MF')) {
        return quickMechName(w.kind);
      }
    }
    if (m.bouncers.length > 0) return quickMechName('BN');
    if (m.splitters.length > 0) return quickMechName('SP');
    if (m.homings.length > 0) return quickMechName('HM');
    return null;
  }

  private ensureInfiniteSchedule(): InfiniteSchedule {
    if (!this.infiniteSchedule) {
      this.infiniteSchedule = buildInfiniteSchedule(this.infiniteSeed);
    }
    const schedule = this.infiniteSchedule;
    const last = schedule.phases[schedule.phases.length - 1];
    if (last && this.time >= last.end) {
      this.infiniteSchedule = buildInfiniteSchedule(this.infiniteSeed, this.time + 4 * 60 * 60);
    }
    return this.infiniteSchedule;
  }

  private enterInfinitePhase(index: number, schedule: InfiniteSchedule): void {
    this.infinitePhaseIndex = index;
    this.infiniteCursor = 0;
    const phase = schedule.phases[index];
    if (!phase) return;
    if (phase.kind === 'surge') {
      // Clean slate for the scripted 3-wave pressure rush (same idea as campaign gauntlets).
      this.obstacles.length = 0;
      this.streamQueue.length = 0;
      this.mechs.clearAll();
      this.infiniteSurgeFired = 0;
      this.infiniteSurgeDone = false;
      this.spawnTimer = 0.4;
      this.emitBanner('GAUNTLET SURGE');
      this.onEvent({ type: 'gauntlet', wave: 1 });
    }
  }

  private updateInfiniteDeep(dt: number, W: number): void {
    const schedule = this.ensureInfiniteSchedule();

    // One-at-a-time unlock banners after DEEP REDLINE.
    while (
      this.infiniteIntroIndex < INFINITE_INTRO.length &&
      this.time >= INFINITE_INTRO[this.infiniteIntroIndex].at
    ) {
      this.emitBanner(INFINITE_INTRO[this.infiniteIntroIndex].title);
      this.infiniteIntroIndex++;
    }

    // Advance the seeded phase sequence without per-frame allocations.
    while (
      this.infinitePhaseIndex + 1 < schedule.phases.length &&
      this.time >= schedule.phases[this.infinitePhaseIndex + 1].start
    ) {
      this.enterInfinitePhase(this.infinitePhaseIndex + 1, schedule);
    }
    const phase = schedule.phases[this.infinitePhaseIndex];
    if (!phase) return;

    // Delayed stream hazards (FS / DS) always drain, including during a surge.
    this.updateStreamQueue(dt, W, W);

    if (phase.kind === 'surge') {
      const rel = this.time - phase.start;
      if (rel < schedule.surgeWindow) {
        for (let i = 0; i < phase.entries.length; i++) {
          const bit = 1 << i;
          if (this.infiniteSurgeFired & bit) continue;
          const entry = phase.entries[i];
          if (rel < entry.t) continue;
          this.infiniteSurgeFired |= bit;
          if (this.spawnInfiniteCode(entry.code, W, true)) {
            this.infinitePoolMask |= INFINITE_CODE_BITS[entry.code] ?? 0;
          } else if (this.availableRoom() >= 1) {
            this.freeBlock(this.pickInfiniteFreeX(64, W), speedFor(this.time), 64, 44, 0, W);
            this.infinitePoolMask |= INFINITE_CODE_BITS.SG ?? 0;
          }
        }
        return;
      }
      if (!this.infiniteSurgeDone) {
        this.infiniteSurgeDone = true;
        this.obstacles.length = 0;
        this.streamQueue.length = 0;
        this.mechs.clearAll();
      }
      if (rel < schedule.surgeWindow + schedule.surgeCalm) return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    const ok = this.spawnNextInfiniteCode(W);
    this.spawnTimer = ok
      ? intervalFor(this.time) * rand(TUNING.intervalJitterMin, TUNING.intervalJitterMax)
      : 0.12;
  }

  private spawnNextInfiniteCode(W: number): boolean {
    const schedule = this.infiniteSchedule;
    if (!schedule) return false;
    const phase = schedule.phases[this.infinitePhaseIndex];
    if (!phase || phase.order.length === 0) return false;
    const n = phase.order.length;
    for (let attempt = 0; attempt < n; attempt++) {
      const code = phase.order[this.infiniteCursor % n];
      this.infiniteCursor = (this.infiniteCursor + 1) % n;
      if (this.time < infiniteUnlockAt(code)) continue;
      if (!this.spawnInfiniteCode(code, W, false)) continue;
      this.infinitePoolMask |= INFINITE_CODE_BITS[code] ?? 0;
      return true;
    }
    return false;
  }

  /** Reachable gap centre for Infinite walls (bounded movement per spawn). */
  private pickInfiniteGap(gap: number, min: number, max: number, W: number, interval: number): number {
    const lo = Math.max(gap / 2 + 10, min);
    const hi = Math.min(W - gap / 2 - 10, max);
    if (hi < lo) return W / 2;
    const delta = 520 * Math.max(0.1, interval);
    const target = clamp(this.player.x + rand(-100, 100), lo, hi);
    const reach = clamp(target, this.prevGapCentre - delta, this.prevGapCentre + delta);
    const out = clamp(reach, lo, hi);
    this.prevGapCentre = out;
    return out;
  }

  /** Free-hazard lane that avoids active fan, laser and speed-zone danger lanes when possible. */
  private pickInfiniteFreeX(w: number, W: number): number {
    const half = w / 2 + 14;
    let lo = half;
    let hi = W - half;
    if (hi <= lo) return W / 2;
    let fanX = NaN;
    const fan = this.mechs.fanAt();
    if (fan) fanX = fan.x;
    if (!Number.isNaN(fanX)) {
      if (fanX >= W / 2) hi = Math.min(hi, fanX - 360 - half);
      else lo = Math.max(lo, fanX + 360 + half);
    }
    let laserX = NaN;
    for (const l of this.mechs.lasers) {
      if (l.state === 'sweep') {
        laserX = l.x;
        break;
      }
    }
    if (!Number.isNaN(laserX)) {
      if (laserX >= W / 2) hi = Math.min(hi, laserX - 160 - half);
      else lo = Math.max(lo, laserX + 160 + half);
    }
    let zoneX = NaN;
    for (const z of this.mechs.zones) {
      if (z.state === 'active' || z.state === 'warn') {
        zoneX = z.x;
        break;
      }
    }
    if (!Number.isNaN(zoneX)) {
      if (zoneX > W / 2) hi = Math.min(hi, zoneX - 550 - half + 14);
      else lo = Math.max(lo, zoneX + 550 + half - 14);
    }
    if (lo >= hi) {
      lo = half;
      hi = W - half;
    }
    return rand(lo, Math.max(lo, hi));
  }

  private pickInfiniteZoneX(W: number): number {
    const half = MECH.zone.width / 2 + 20;
    const lo = Math.min(half, W / 2);
    const hi = Math.max(lo, W - half);
    const leftHi = Math.max(lo, Math.min(hi, W * 0.34));
    const rightLo = Math.min(hi, Math.max(lo, W * 0.66));
    for (let i = 0; i < 10; i++) {
      const left = Math.random() < 0.5;
      const a = left ? lo : rightLo;
      const b = left ? leftHi : hi;
      if (b <= a) continue;
      const x = rand(a, b);
      let clearFan = true;
      for (const f of this.mechs.fans) {
        if (Math.abs(x - f.x) <= MECH.fan.safe + MECH.zone.width / 2) {
          clearFan = false;
          break;
        }
      }
      if (clearFan) return x;
    }
    return clamp(W * 0.25, lo, hi);
  }

  /** Spawn one code from the full campaign pool using Infinite field width and fairness rules. */
  private spawnInfiniteCode(code: LevelCode, W: number, surge: boolean): boolean {
    const speed = speedFor(this.time);
    const interval = intervalFor(this.time);
    const fanBusy = this.mechs.fanBusy();
    const hasZone = this.mechs.zones.length > 0;
    const hasLaser = this.mechs.lasers.length > 0;
    if (fanBusy && !INFINITE_FAN_SAFE.has(code)) return false;
    if (hasLaser && code !== 'SG' && code !== 'PR') return false;
    if (hasZone && INFINITE_WALL_CODES.has(code)) return false;

    switch (code) {
      case 'SG': {
        if (this.availableRoom() < 1) return false;
        const z = this.mechs.zoneActive();
        const inside = z !== null && Math.random() < 0.4;
        const x = inside && z ? z.x : this.pickInfiniteFreeX(64, W);
        this.freeBlock(x, speed, 64, 44, 0, W);
        return true;
      }
      case 'PR': {
        const gap = 280;
        const w = 88;
        if (this.availableRoom() < 2) return false;
        if (W < gap + w * 2 + 24) return false;
        let centre = this.pickInfiniteGap(gap, gap / 2 + 100, W - gap / 2 - 100, W, interval);
        if (hasLaser) {
          const l = this.mechs.lasers[0];
          if (Math.abs(centre - l.x) < 160) {
            centre = clamp(l.x + (l.x > W / 2 ? -180 : 180), gap / 2 + 100, W - gap / 2 - 100);
            this.prevGapCentre = centre;
          }
        }
        this.spawnPairAt(centre, gap, speed, false, W);
        return true;
      }
      case 'WG': {
        if (this.availableRoom() < 1) return false;
        const gap = clamp(W * 0.4, 230, 320);
        if (W < gap + 44) return false;
        const centre = this.pickInfiniteGap(gap, gap / 2 + 30, W - gap / 2 - 30, W, interval);
        this.mechs.spawnWall('WG', [{ centre, width: gap }], speed, { gauntlet: surge });
        return true;
      }
      case 'ST': {
        if (this.availableRoom() < 1) return false;
        const gap = 300;
        if (W < gap + 44) return false;
        const centre = this.pickInfiniteGap(gap, gap / 2 + 20, W - gap / 2 - 20, W, interval);
        this.mechs.spawnST(centre, speed, gap);
        return true;
      }
      case 'DG': {
        const gap = 230;
        const sep = 300;
        if (this.availableRoom() < 1) return false;
        if (W < gap + sep + 60) return false;
        const half = gap / 2 + 30;
        const onLeft = this.player.x <= W / 2;
        let c1: number;
        let c2: number;
        if (onLeft) {
          c1 = this.pickInfiniteGap(gap, half, W - half - sep, W, interval);
          c2 = c1 + sep;
        } else {
          c1 = this.pickInfiniteGap(gap, half + sep, W - half, W, interval);
          c2 = c1 - sep;
        }
        const low = Math.min(c1, c2);
        const high = Math.max(c1, c2);
        this.mechs.spawnWall(
          'DG',
          [{ centre: low, width: gap }, { centre: high, width: gap }],
          speed,
          { gauntlet: surge },
        );
        return true;
      }
      case 'DR': {
        const gap = 280;
        if (this.availableRoom() < 1) return false;
        if (W < gap + 44) return false;
        const minC = Math.min(250, Math.max(gap / 2 + 10, W * 0.25));
        const maxC = W - minC;
        const centre = this.pickInfiniteGap(gap, minC, maxC, W, interval);
        this.mechs.spawnDR(clamp(centre, minC, maxC), gap, speed);
        return true;
      }
      case 'FS':
      case 'DS': {
        const count = code === 'DS' ? 5 : 4;
        const spacing = code === 'DS' ? 0.3 : 0.32;
        if (this.availableRoom() < count) return false;
        const x = this.pickInfiniteFreeX(64, W);
        const vx = code === 'DS' ? (x <= W / 2 ? 90 : -90) : 0;
        this.freeBlock(x, speed, 64, 44, vx, W);
        for (let i = 1; i < count; i++) this.streamQueue.push({ at: this.time + spacing * i, x, vx, speed });
        return true;
      }
      case 'CO':
      case 'CC': {
        // CC is the narrow corridor (230 gap); CO is the standard 240 gap.
        const gap = code === 'CC' ? 230 : 240;
        if (W < gap + 70) return false;
        const room = this.availableRoom();
        if (room < 3) return false;
        const blocks = Math.min(4, room);
        const centre = this.pickInfiniteGap(gap, gap / 2 + 20, W - gap / 2 - 20, W, interval);
        this.spawnCorridor(centre, gap, blocks, speed, W);
        return true;
      }
      case 'MG': {
        const gap = 240;
        if (this.availableRoom() < 1) return false;
        if (this.time - this.lastMGAt < 1.2) return false;
        if (W < gap + 30) return false;
        const centre = this.pickInfiniteGap(gap, gap / 2 + 30, W - gap / 2 - 30, W, interval);
        this.mechs.spawnMG(centre, gap, speed, { centre, gauntlet: surge });
        this.lastMGAt = this.time;
        return true;
      }
      case 'BN': {
        if (this.availableRoom() < 1 || this.mechs.bouncers.length >= 2) return false;
        this.mechs.spawnBN(this.pickInfiniteFreeX(70, W), speed, { gauntlet: surge });
        return true;
      }
      case 'LS': {
        if (this.availableRoom() < 1) return false;
        if (this.mechs.lasers.length > 0 || this.mechs.laserCooldown > 0) return false;
        if (this.mechs.walls.length > 0 || fanBusy || hasZone) return false;
        this.mechs.spawnLS(Math.random() < 0.5 ? 'left' : 'right', {
          warn: MECH.laser.warn,
          sweep: MECH.laser.crossing,
          gauntlet: surge,
        });
        this.emitBanner('LASER INCOMING');
        return true;
      }
      case 'SP': {
        if (this.availableRoom() < 2 || this.mechs.splitters.length >= 2) return false;
        const centre = this.pickInfiniteGap(
          150,
          MECH.splitter.w / 2 + 10,
          W - MECH.splitter.w / 2 - 10,
          W,
          interval,
        );
        this.mechs.spawnSP(centre, speed, { gauntlet: surge });
        return true;
      }
      case 'CG': {
        if (this.availableRoom() < 1) return false;
        if (W < 680) return false;
        const fixedGap = 280;
        const closeGap = 260;
        const sep = (fixedGap + closeGap) / 2 + 100;
        let fixedCentre = this.pickInfiniteGap(fixedGap, fixedGap / 2 + 20, W - fixedGap / 2 - 20, W, interval);
        let closeCentre = fixedCentre + sep;
        if (closeCentre > W - closeGap / 2 - 20 || closeCentre < closeGap / 2 + 20) {
          closeCentre = fixedCentre - sep;
        }
        if (closeCentre > W - closeGap / 2 - 20 || closeCentre < closeGap / 2 + 20) {
          const minFixed = fixedGap / 2 + 20;
          const maxFixed = W - fixedGap / 2 - 20;
          if (this.player.x <= W / 2) {
            const hiFixed = Math.min(maxFixed, W - closeGap / 2 - 20 - sep);
            if (hiFixed < minFixed) return false;
            fixedCentre = clamp(fixedCentre, minFixed, hiFixed);
            closeCentre = fixedCentre + sep;
          } else {
            const loFixed = Math.max(minFixed, closeGap / 2 + 20 + sep);
            if (loFixed > maxFixed) return false;
            fixedCentre = clamp(fixedCentre, loFixed, maxFixed);
            closeCentre = fixedCentre - sep;
          }
        }
        this.mechs.spawnCG(fixedCentre, fixedGap, closeCentre, closeGap, speed, { gauntlet: surge });
        return true;
      }
      case 'HM': {
        if (this.availableRoom() < 1 || this.mechs.homings.length >= 1) return false;
        if (fanBusy || hasLaser) return false;
        const x = clamp(this.player.x + rand(-260, 260), 60, Math.max(60, W - 60));
        this.mechs.spawnHM(x, speed, { gauntlet: surge });
        return true;
      }
      case 'FN': {
        if (this.availableRoom() < 1 || this.mechs.fans.length > 0 || this.mechs.fanClear > 0) return false;
        if (hasLaser || hasZone || this.mechs.walls.length > 0) return false;
        if (this.time - this.lastFanAt < 1.5) return false;
        this.lastFanAt = this.time;
        this.fnUsed++;
        const lo = Math.min(MECH.fan.hubMin, W / 2);
        const hi = Math.max(lo, Math.min(MECH.fan.hubMax, W - 360));
        this.mechs.spawnFN(hi > lo ? rand(lo, hi) : lo, { gauntlet: surge });
        this.emitBanner('FAN INCOMING');
        return true;
      }
      case 'MF': {
        if (this.availableRoom() < 1) return false;
        if (hasLaser || fanBusy) return false;
        if (this.mechs.mirrorCooldown > 0) return false;
        let gaps: Array<{ centre: number; width: number }>;
        const useDouble = Math.random() < 0.5 && W >= 590;
        if (useDouble) {
          const gap = 230;
          const sep = 320;
          const half = gap / 2 + 20;
          const onLeft = this.player.x <= W / 2;
          const c1 = onLeft
            ? this.pickInfiniteGap(gap, half, W - half - sep, W, interval)
            : this.pickInfiniteGap(gap, half + sep, W - half, W, interval);
          const c2 = onLeft ? c1 + sep : c1 - sep;
          gaps = [
            { centre: Math.min(c1, c2), width: gap },
            { centre: Math.max(c1, c2), width: gap },
          ];
        } else {
          const gap = 280;
          if (W < gap + 60) return false;
          const c = this.pickInfiniteGap(gap, gap / 2 + 20, W - gap / 2 - 20, W, interval);
          gaps = [{ centre: c, width: gap }];
        }
        this.mfUsed++;
        this.mechs.mirrorCooldown = MECH.mirror.cooldown;
        this.mechs.spawnMF(gaps, speed, MECH.mirror.preview, MECH.mirror.flipTime, { gauntlet: surge });
        this.emitBanner('MIRROR');
        return true;
      }
      case 'SZ': {
        if (this.availableRoom() < 1) return false;
        if (this.mechs.zones.length > 0 || this.mechs.fans.length > 0 || hasLaser) return false;
        this.szUsed++;
        this.mechs.spawnSZ(this.pickInfiniteZoneX(W), MECH.zone.width, { gauntlet: surge });
        this.emitBanner('SPEED ZONE');
        return true;
      }
      default:
        return false;
    }
  }

  private moveObstacles(dt: number): void {
    const W = this.world.width;
    const pad = 8;
    // Slow-Mo: hazards fall at 60% speed, including the ones already on screen.
    const slow = this.powers.slow > 0 ? POWER.slowFactor : 1;
    for (const o of this.obstacles) {
      // Speed Zones: free hazards inside fall at 1.35x (Campaign and Infinite).
      const zone = this.mechs.speedFactor(o);
      o.y += o.vy * dt * slow * zone;
      o.phase += dt;
      if (o.vx !== 0) {
        o.x += o.vx * dt;
        if (o.bounce === false) continue;
        const half = o.w / 2;
        if (o.x - half < -pad) {
          o.x = -pad + half;
          o.vx = Math.abs(o.vx);
        } else if (o.x + half > W + pad) {
          o.x = W + pad - half;
          o.vx = -Math.abs(o.vx);
        }
      }
    }
  }

  private movePickups(dt: number): void {
    const p = this.player;
    const magnet = this.powers.magnet > 0;
    for (const q of this.pickups) {
      if (magnet && q.kind === 'bonus') {
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const dist = Math.hypot(dx, dy);
        if (dist < POWER.magnetRadius && dist > 1) {
          q.x += (dx / dist) * POWER.magnetSpeed * dt;
          q.y += (dy / dist) * POWER.magnetSpeed * dt;
          q.phase += dt;
          continue;
        }
      }
      q.y += q.vy * dt;
      q.phase += dt;
    }
    for (const t of this.powerTokens) {
      t.y += t.vy * dt;
      t.phase += dt;
    }
  }

  private cull(): void {
    const H = this.world.height;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (o.y - o.h / 2 > H + 70) this.obstacles.splice(i, 1);
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      if (this.pickups[i].y - this.pickups[i].radius > H + 50) this.pickups.splice(i, 1);
    }
    for (let i = this.powerTokens.length - 1; i >= 0; i--) {
      if (this.powerTokens[i].y - this.powerTokens[i].radius > H + 50) this.powerTokens.splice(i, 1);
    }
  }

  private collide(): void {
    const p = this.player;
    const hitR = PLAYER.hitRadius;
    const inset = PLAYER.hazardInset;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      // Hazards are treated 2.5 units smaller on every side: forgiving, but the orb looks the same.
      const hit = circleHitsRect(
        p.x,
        p.y,
        hitR,
        o.x - o.w / 2 + inset,
        o.y - o.h / 2 + inset,
        Math.max(1, o.w - inset * 2),
        Math.max(1, o.h - inset * 2),
      );
      if (!hit) continue;
      if (this.invulnerable) continue;
      // Ghost: no hazard can hit, and the shield does not smash while it is on.
      if (this.powers.ghost > 0) {
        if (!this.ghostTouched.has(o.id)) {
          this.ghostTouched.add(o.id);
          this.ghostPasses++;
          this.onEvent({ type: 'ghost-pass', count: this.ghostPasses });
        }
        continue;
      }
      if (this.shieldTime > 0) {
        this.obstacles.splice(i, 1);
        this.smashes++;
        if (!this.campaign) this.addScore(SCORING.smashPoints * this.scoreMultiplier());
        this.graceTime = PLAYER.smashGrace;
        this.bumpCombo();
        this.smashFx(o);
        this.onEvent({ type: 'smash' });
      } else if (this.graceTime > 0 || this.mercyTime > 0) {
        // Forgiveness window: pass through without damage.
      } else {
        this.die(o);
        return;
      }
    }

    // Campaign mechanics (walls, bouncing hazards, lasers, splitters, fans, motes).
    const mhit = this.mechs.hitTest(p.x, p.y, hitR);
    if (mhit) {
      if (this.invulnerable || this.powers.ghost > 0) {
        // No damage while invulnerable or in Ghost.
        if (!this.invulnerable && this.powers.ghost > 0) {
          const refId = (mhit.ref as { id?: number }).id ?? 0;
          if (refId && !this.ghostMechTouched.has(refId)) {
            this.ghostMechTouched.add(refId);
            this.ghostPasses++;
            this.onEvent({ type: 'ghost-pass', count: this.ghostPasses });
          }
        }
      } else if (this.shieldTime > 0) {
        this.mechs.smash(mhit);
        this.smashes++;
        if (!this.campaign) this.addScore(SCORING.smashPoints * this.scoreMultiplier());
        this.graceTime = PLAYER.smashGrace;
        this.bumpCombo();
        this.smashFx({ x: mhit.x, y: mhit.y, w: mhit.w, h: mhit.h });
        this.onEvent({ type: 'smash' });
      } else if (this.graceTime > 0 || this.mercyTime > 0) {
        // Forgiveness window: pass through without damage.
      } else {
        this.dieFrom(mhit.x, mhit.y, mhit.w, mhit.h);
        return;
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const q = this.pickups[i];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const reach = PLAYER.hitRadius + q.radius + PLAYER.pickupBonus;
      if (dx * dx + dy * dy > reach * reach) continue;
      this.pickups.splice(i, 1);
      p.pulse = 1;
      if (q.kind === 'shield') {
        this.shieldTime = SHIELD.duration;
        if (this.campaign) this.addScore(CAMPAIGN_SCORING.shield * this.scoreMultiplier());
        this.bumpCombo();
        this.addFloater(q.x, q.y - 14, 'SHIELD', 34, '255,214,102', 1.0, -46);
        this.pickupFx(q.x, q.y, true);
        this.onEvent({ type: 'pickup', kind: 'shield' });
      } else {
        const points = (this.campaign ? CAMPAIGN_SCORING.star : SCORING.bonusPoints) * this.scoreMultiplier();
        this.addScore(points);
        this.bumpCombo();
        this.addStarPop(q.x, q.y, `+${Math.round(points)}`);
        this.starPickupFx(q.x, q.y);
        this.onEvent({ type: 'pickup', kind: 'bonus' });
      }
    }

    // Power tokens: collect when the orb edge touches the glow (POWER.reach = 74).
    // A locked protective token stays on the field.
    for (let i = this.powerTokens.length - 1; i >= 0; i--) {
      const t = this.powerTokens[i];
      const dx = t.x - p.x;
      const dy = t.y - p.y;
      if (dx * dx + dy * dy > POWER.reach * POWER.reach) continue;
      if ((t.kind === 'slow' || t.kind === 'ghost' || t.kind === 'freeze') && this.protectLock > 0) continue;
      this.powerTokens.splice(i, 1);
      this.applyPower(t.kind);
    }
  }

  private spawnPowerToken(): void {
    const W = this.world.width;
    const r = POWER.radius;
    const kind = pickPowerKind();
    const x = clamp(this.player.x + rand(-0.3, 0.3) * W, 44 + r, Math.max(44 + r + 1, W - 44 - r));
    this.powerTokens.push({
      id: this.nextPowerId++,
      kind,
      x,
      y: -r - 20,
      vy: POWER.fallSpeed,
      radius: r,
      phase: rand(0, TAU),
    });
  }

  /** Apply a collected power. Bomb and Aegis are instant; the others fill their slot. */
  private applyPower(kind: PowerKind): void {
    const p = this.player;
    p.pulse = 1;
    // Campaign: collecting any power token pays 100 x m(L).
    if (this.campaign) this.addScore(CAMPAIGN_SCORING.token * this.scoreMultiplier());
    if (kind === 'aegis') {
      // Two shield charges: one active now and one extra charge when it ends.
      this.shieldTime = SHIELD.duration;
      this.shieldCharges = POWER.aegisCharges;
      this.bumpCombo();
      this.powerPickupFx(p.x, p.y, 'aegis');
      this.onEvent({ type: 'power', kind, duration: 0 });
      return;
    }
    if (kind === 'bomb') {
      let cleared = this.obstacles.length;
      const mechCleared = this.mechs.clearAll();
      cleared += mechCleared;
      const points = this.campaign
        ? cleared * CAMPAIGN_SCORING.bombPerHazard
        : Math.min(POWER.bombMaxPoints, cleared * POWER.bombPoints);
      this.obstacles.length = 0;
      if (points > 0) this.addScore(points * this.scoreMultiplier());
      this.bumpCombo();
      // Pickup cue for the bomb token (non-RM ring/sparks + 30 ms freeze), then the smash.
      if (!this.reducedMotion) this.powerPickupFx(p.x, p.y, 'bomb');
      this.bombFx(p.x, p.y);
      this.onEvent({ type: 'bomb', cleared, points });
      return;
    }
    const duration =
      kind === 'slow'
        ? POWER.slowDuration
        : kind === 'ghost'
          ? POWER.ghostDuration
          : kind === 'magnet'
            ? POWER.magnetDuration
            : kind === 'freeze'
              ? POWER.freezeDuration
              : POWER.doubleDuration;
    // A new Ghost token starts a fresh "one Ghost" count; refreshing during Ghost keeps it.
    if (kind === 'ghost' && this.powers.ghost <= 0) {
      this.ghostPasses = 0;
      this.ghostTouched.clear();
      this.ghostMechTouched.clear();
    }
    // A new token of the same slot replaces it and refreshes the timer.
    this.powers[kind] = duration;
    this.bumpCombo();
    this.powerPickupFx(p.x, p.y, kind);
    this.onEvent({ type: 'power', kind, duration });
  }

  /** Shared power-up pickup cue: ring 12 -> 56u, 8 sparks in the pickup colour, 30 ms freeze. */
  private powerPickupFx(x: number, y: number, kind: PowerKind): void {
    const pr = FEEL.powerRing;
    const rgb = POWER_COLORS[kind];
    this.lastIcon = { kind };
    this.juiceRing('power', x, y, pr.r0, pr.r1, pr.ms, pr.width, rgb, pr.rmMs);
    if (this.reducedMotion) return;
    this.particles.emit({
      count: FEEL.powerSparks,
      x,
      y,
      speedMin: 60,
      speedMax: 240,
      lifeMin: 0.18,
      lifeMax: 0.32,
      sizeMin: 1.8,
      sizeMax: 4.2,
      colors: [rgb, '255,255,255'],
      shape: 'spark',
      drag: 2.6,
      alpha: 0.95,
    });
    this.logSparks('power', FEEL.powerSparks, rgb);
    this.freeze(FEEL.powerFreezeMs);
  }

  private bombFx(x: number, y: number): void {
    this.bombEvents++;
    const b = FEEL.bomb;
    this.lastIcon = { kind: 'bomb' };
    // Reduce Motion: one 260 ms static ring and the sound only.
    this.juiceRing('bomb', x, y, b.r0, b.r1, b.ms, b.width, b.rgb, b.rmMs);
    if (this.reducedMotion) return;
    this.particles.emit({
      count: FEEL.bombSparks,
      x,
      y,
      speedMin: 120,
      speedMax: 520,
      lifeMin: 0.26,
      lifeMax: 0.42,
      sizeMin: 2,
      sizeMax: 5.5,
      colors: ['255,90,54', '255,159,67', '255,211,77'],
      shape: 'spark',
      drag: 2.4,
      alpha: 0.95,
    });
    this.logSparks('bomb', FEEL.bombSparks, '255,159,67');
    this.addGlow('screen', 0, 0, FEEL.bombGlow.rgb, FEEL.bombGlow.peak, FEEL.bombGlow.upMs, FEEL.bombGlow.downMs);
    this.freeze(FEEL.bombFreezeMs);
    this.shakeWith(FEEL.bombShake, FEEL.bombShakeMs);
  }

  private spawnPickup(kind: PickupKind): void {
    const W = this.world.width;
    const r = PICKUP.radius;
    const minX = 44 + r;
    const maxX = W - 44 - r;
    if (maxX <= minX) return;

    let x = clamp(this.player.x + rand(-0.32, 0.32) * W, minX, maxX);
    for (let i = 0; i < 7; i++) {
      const candidate = i % 2 === 0 ? rand(minX, maxX) : clamp(this.player.x + rand(-0.34, 0.34) * W, minX, maxX);
      const blocked = this.obstacles.some(
        (o) => o.y - o.h / 2 < 260 && Math.abs(o.x - candidate) < o.w / 2 + r + 26,
      );
      if (!blocked) {
        x = candidate;
        break;
      }
    }

    const speed = Math.min(PICKUP.speedMax, PICKUP.speedBase + PICKUP.speedPerSecond * this.time);
    this.pickups.push({
      id: this.nextPickupId++,
      kind,
      x,
      y: -r - 16,
      vy: speed,
      radius: r,
      phase: rand(0, TAU),
    });
  }

  private dieFrom(x: number, y: number, w: number, h: number): void {
    this.die({ x, y, w, h });
  }

  private die(_obstacle: { x: number; y: number; w: number; h: number }): void {
    const p = this.player;
    p.alive = false;
    this.mode = 'dying';
    this.shieldTime = 0;
    this.shieldCharges = 0;
    this.feverTime = 0;
    this.graceTime = 0;
    this.mercyTime = 0;
    this.powers = { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 };
    this.protectLock = 0;
    this.combo = 0;
    this.comboTrail.length = 0;
    this.trailSamples.length = 0;
    const go = FEEL.gameover;
    const pink = '255,62,165';
    // Pink ring + 16 shards at the hit (all finish inside 400 ms). Reduce Motion keeps a static ring only.
    this.juiceRing('gameover', p.x, p.y, go.ringR0, go.ringR1, go.ringMs, 6, pink, go.rmRingMs);
    if (!this.reducedMotion) {
      this.particles.emit({
        count: go.shards,
        x: p.x,
        y: p.y,
        speedMin: 90,
        speedMax: 460,
        lifeMin: 0.18,
        lifeMax: 0.34,
        sizeMin: 3,
        sizeMax: 8,
        colors: [pink, '255,107,129', '255,211,77'],
        shape: 'shard',
        drag: 1.8,
        gravity: 200,
        rotSpeed: 12,
        alpha: 0.95,
      });
      this.logSparks('gameover', go.shards, pink);
      this.shakeWith(go.shake, go.shakeMs);
      this.freeze(go.freezeMs);
      // Red/mythic box skins get a capped death bloom on top of the normal burst.
      if (this.skin.box?.tier === 'red' || this.skin.box?.tier === 'mythic') {
        this.particles.ring(p.x, p.y, p.radius * 0.8, 420, 0.5, 8, this.skin.glow);
        this.particles.emit({
          count: 18,
          x: p.x,
          y: p.y,
          speedMin: 80,
          speedMax: 380,
          lifeMin: 0.22,
          lifeMax: 0.42,
          sizeMin: 2.4,
          sizeMax: 6,
          colors: this.skin.trail,
          shape: 'sparkle',
          drag: 1.9,
          gravity: 120,
          alpha: 0.9,
        });
      }
    }
    this.onEvent({ type: 'death' });
  }

  /** Shield block: ring 28 -> 84u (320 ms), 10 blue shards, local blue glow, 40 ms freeze, 4u shake. */
  private smashFx(o: { x: number; y: number; w: number; h: number }): void {
    const p = this.player;
    const x = clamp(p.x, o.x - o.w / 2, o.x + o.w / 2);
    const y = clamp(p.y, o.y - o.h / 2, o.y + o.h / 2);
    const sh = FEEL.shieldHit;
    if (!this.reducedMotion) {
      this.addFloater(
        o.x,
        o.y - 10,
        `+${Math.round(SCORING.smashPoints * this.scoreMultiplier())}`,
        26,
        '255,214,102',
        0.72,
        -34,
      );
    }
    this.juiceRing('shield-hit', x, y, sh.r0, sh.r1, sh.ms, sh.width, sh.rgb, sh.rmMs);
    if (this.reducedMotion) return;
    this.particles.emit({
      count: FEEL.shieldShards,
      x,
      y,
      speedMin: 120,
      speedMax: 420,
      lifeMin: 0.2,
      lifeMax: 0.34,
      sizeMin: 3,
      sizeMax: 7,
      colors: ['88,166,255', '165,243,252', '53,242,255'],
      shape: 'shard',
      drag: 1.8,
      gravity: 180,
      rotSpeed: 10,
      alpha: 0.95,
    });
    this.logSparks('shield-hit', FEEL.shieldShards, sh.rgb);
    this.addGlow('local', p.x, p.y, FEEL.shieldGlow.rgb, FEEL.shieldGlow.peak, FEEL.shieldGlow.upMs, FEEL.shieldGlow.downMs);
    this.freeze(FEEL.shieldFreezeMs);
    this.shakeWith(FEEL.shieldShake, FEEL.shieldShakeMs);
  }

  /** Star collect: ring 10 -> 44u (220 ms), 8 gold sparks; Reduce Motion keeps the ring only. */
  private starPickupFx(x: number, y: number): void {
    const st = FEEL.star;
    this.juiceRing('star', x, y, st.r0, st.r1, st.ms, st.width, st.rgb, st.rmMs);
    if (this.reducedMotion) return;
    this.particles.emit({
      count: FEEL.starSparks,
      x,
      y,
      speedMin: 60,
      speedMax: 240,
      lifeMin: 0.18,
      lifeMax: 0.32,
      sizeMin: 1.8,
      sizeMax: 4,
      colors: ['255,211,77', '255,227,150', '255,243,196'],
      shape: 'spark',
      drag: 2.6,
      alpha: 0.95,
    });
    this.logSparks('star', FEEL.starSparks, st.rgb);
  }

  private pickupFx(x: number, y: number, shield: boolean): void {
    if (this.reducedMotion) return;
    this.shake = Math.max(this.shake, 4);
    this.particles.emit({
      count: shield ? 30 : 22,
      x,
      y,
      speedMin: 80,
      speedMax: shield ? 420 : 350,
      lifeMin: 0.22,
      lifeMax: 0.38,
      sizeMin: 2,
      sizeMax: 5.5,
      colors: GOLD,
      drag: 2.4,
      gravity: 60,
    });
    this.particles.emit({
      count: 8,
      x,
      y,
      speedMin: 100,
      speedMax: 320,
      lifeMin: 0.16,
      lifeMax: 0.3,
      sizeMin: 2,
      sizeMax: 4,
      colors: ['255,243,196', '255,255,255'],
      shape: 'spark',
      drag: 2.8,
    });
    this.particles.ring(x, y, 14, shield ? 420 : 320, shield ? 0.36 : 0.3, 8, '255,214,102');
    if (shield) this.particles.ring(x, y, 8, 200, 0.36, 5, '165,243,252');
  }

  private shieldExpiredFx(): void {
    if (this.reducedMotion) return;
    const p = this.player;
    this.particles.emit({
      count: 16,
      x: p.x,
      y: p.y,
      speedMin: 60,
      speedMax: 240,
      lifeMin: 0.18,
      lifeMax: 0.34,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: GOLD,
      drag: 2.6,
      offset: p.radius * 1.6,
    });
    this.particles.ring(p.x, p.y, p.radius * SHIELD.radiusScale, 160, 0.3, 5, '255,214,102');
  }

  private emitTrail(): void {
    if (this.reducedMotion) return;
    const p = this.player;
    const r = p.radius;
    const star = this.skin.style === 'star';
    const sparkle = star && Math.random() < 0.55;
    const boxTrail = this.skin.box?.trail;
    if (boxTrail === 'none') return;
    const fx = boxTrail ? BOX_TRAIL_FX[boxTrail] : null;
    const red = this.skin.box?.tier === 'red';
    const count = (fx?.count ?? 1) + (red ? 1 : 0);
    const wobble = boxTrail === 'wobble' || boxTrail === 'ribbon' || boxTrail === 'bolts';
    this.particles.emit({
      count,
      x: p.x + rand(-r * 0.45, r * 0.45),
      y: p.y + rand(-r * 0.2, r * 0.55),
      speedMin: 6,
      speedMax: 34,
      lifeMin: 0.26,
      lifeMax: 0.38,
      sizeMin: sparkle ? 2.8 : (fx?.size ?? 2.2) * 0.8,
      sizeMax: sparkle ? 4.6 : (fx?.size ?? 2.2) * 1.5,
      colors: sparkle ? ['255,255,255', '255,243,196'] : this.skin.trail,
      shape: sparkle ? 'sparkle' : (fx?.shape ?? 'dot'),
      drag: 2.2,
      alpha: sparkle ? 0.9 : (fx?.alpha ?? 0.7),
      biasY: fx?.biasY ?? 62,
      // Volt and a few box trail words add a zigzag (skipped with Reduce Motion, which exits above).
      biasX:
        -this.playerVx * 0.07 +
        (this.skin.style === 'volt' ? Math.sin(this.time * 26) * 26 : 0) +
        (wobble ? Math.sin(this.time * 18) * 18 : 0),
    });
  }

  private addFloater(x: number, y: number, text: string, size: number, rgb: string, life = 0.9, vy = -44): void {
    // Keep labels fully on screen even when an event happens near an edge.
    const margin = size * 2.4;
    const fx = clamp(x, margin, Math.max(margin, this.world.width - margin));
    // Drop the oldest label when the list is full.
    if (this.floaters.length >= MAX_FLOATERS) this.floaters.shift();
    this.floaters.push({ x: fx, y, vy, text, life, maxLife: life, size, rgb });
  }

  private updateFloaters(dt: number): void {
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y += f.vy * dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }
}
