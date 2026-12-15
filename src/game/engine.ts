/**
 * Game simulation: player, obstacles, pickups, collisions, difficulty and effects.
 * No DOM access and no rendering here — the engine only mutates its own state.
 */

import { DIFFICULTY, JUICE, PICKUP, PLAYER, POWER, SCORING, SHIELD, TUNING, WORLD_HEIGHT } from './config';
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
import { ParticleSystem } from './particles';
import {
  Spawner,
  deepMechanicActive,
  deepTierFor,
  infiniteMultiplierFor,
  levelFor,
  levelInfo,
  speedFor,
} from './spawner';
import { getSkin, type SkinDef } from './skins';
import type {
  ControlState,
  Floater,
  GameEvent,
  Obstacle,
  Pickup,
  PickupKind,
  PlayerView,
  PowerKind,
  PowerSlot,
  PowerToken,
} from './types';

export interface EngineOptions {
  onEvent?: (event: GameEvent) => void;
  reducedMotion?: boolean;
}

export interface WorldLayout {
  width: number;
  height: number;
  /** Distance of the player's centre from the bottom edge, in world units. */
  bottomOffset: number;
}

/** Hard cap on floating labels, so a busy run cannot grow the list without limit. */
const MAX_FLOATERS = 24;

const GOLD = ['255,197,61', '255,214,102', '255,243,196'];
const POWER_SLOTS: readonly PowerSlot[] = ['slow', 'ghost', 'magnet', 'double'];
const POWER_COLORS: Record<PowerKind, string> = {
  slow: '0,229,255',
  ghost: '178,107,255',
  magnet: '156,255,58',
  double: '255,138,0',
  bomb: '255,46,136',
};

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
  MG: 9, BN: 8, LS: 5, SP: 8, GT: 0, CG: 8, HM: 6, BL: 3, GW: 4, FN: 4, MF: 5, SZ: 4,
};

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

const CONFETTI_COLORS = ['255,107,129', '255,197,61', '125,211,252', '192,132,252', '255,255,255', '244,114,182'];
const NEAR_MISS_COLORS = ['255,255,255', '224,242,254', '191,219,254'];

export class GameEngine {
  readonly particles = new ParticleSystem();
  readonly obstacles: Obstacle[] = [];
  readonly pickups: Pickup[] = [];
  readonly floaters: Floater[] = [];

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
  mode: 'running' | 'dying' | 'won' = 'running';
  /** Infinite or campaign run. */
  runMode: 'infinite' | 'campaign' = 'infinite';
  /** Active campaign level definition (null in Infinite). */
  campaign: LevelDef | null = null;
  readonly mechs = new MechSystem();
  /** Last banner text (LASER INCOMING, LIGHTS OUT, ...). */
  banner = '';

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
  /** Active power-up timers in seconds (0 = off). Bomb is instant and never stored. */
  powers: Record<PowerSlot, number> = { slow: 0, ghost: 0, magnet: 0, double: 0 };
  /** Seconds before the other protective power may start. */
  protectLock = 0;
  /** Hazards passed through during the current Ghost activation (one count per hazard). */
  ghostPasses = 0;
  private ghostTouched = new Set<number>();
  private ghostMechTouched = new Set<number>();
  /** Near misses in a row, and the time of the last one. */
  combo = 0;
  lastNearMissTime = -99;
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
  private gwUsed = 0;
  private fnUsed = 0;
  private mfUsed = 0;
  private szUsed = 0;
  private altGapMech: 'MG' | 'CG' = 'MG';
  private nextGwAt = 8;
  private soloBlFired = 0;
  private gauntletRun: {
    def: GauntletDef;
    start: number;
    fired: boolean[];
    wave: number;
    active: boolean;
    done: boolean;
    cleared: boolean;
  } | null = null;
  private deepTier = -1;
  private deepMechTimer = 6;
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
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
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
    this.gwUsed = 0;
    this.fnUsed = 0;
    this.mfUsed = 0;
    this.szUsed = 0;
    this.altGapMech = 'MG';
    this.nextGwAt = 8;
    this.soloBlFired = 0;
    this.deepTier = -1;
    this.deepMechTimer = 6;
    this.nextObstacleId = 1_000_000;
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
      };
    }

    this.obstacles.length = 0;
    this.pickups.length = 0;
    this.floaters.length = 0;
    this.particles.clear();
    this.spawner.reset();

    this.time = 0;
    this.score = 0;
    this.level = campaignLevel ? campaignLevel.id : 1;
    this.shieldTime = 0;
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
    this.powers = { slow: 0, ghost: 0, magnet: 0, double: 0 };
    this.ghostPasses = 0;
    this.ghostTouched.clear();
    this.ghostMechTouched.clear();
    this.protectLock = 0;
    this.combo = 0;
    this.lastNearMissTime = -99;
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
    }
  }

  update(dt: number, control: ControlState): void {
    // Trim particle emission during the two heaviest phases (blackout and gauntlet).
    const blackoutPhase = this.mechs.blackoutIntensity() > 0.02;
    const gauntletPhase = Boolean(this.gauntletRun && this.gauntletRun.active && !this.gauntletRun.done);
    this.particles.setDensity(blackoutPhase ? 0.55 : gauntletPhase ? 0.7 : 1);
    this.particles.update(dt);
    this.updateFloaters(dt);
    this.shake *= Math.exp(-9 * dt);
    if (this.shake < 0.05) this.shake = 0;
    this.flash = Math.max(0, this.flash - dt * 4.2);
    const p = this.player;
    p.pulse *= Math.exp(-7 * dt);
    if (p.pulse < 0.005) p.pulse = 0;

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
        if (kind === 'slow' || kind === 'ghost') this.protectLock = POWER.lockSeconds;
        this.onEvent({ type: 'power-end', kind });
      }
    }
    if (this.protectLock > 0) {
      this.protectLock -= dt;
      if (this.protectLock < 0) this.protectLock = 0;
    }
    // The combo resets after 4 s without a near miss.
    if (this.combo > 0 && this.time - this.lastNearMissTime > JUICE.comboWindow) this.combo = 0;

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
        this.shieldExpiredFx();
        this.onEvent({ type: 'shield-end' });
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

      // DEEP REDLINE mechanics join after 240 s in this order: BN, LS, SP, HM, GW, FN, MF, SZ.
      this.updateDeepMechanics(dt, W);
    }

    // Mechanics update (warnings, timers, movement), fields, then hazards.
    this.mechs.update(dt, {
      playerX: p.x,
      playerY: p.y,
      obstacles: this.obstacles,
      slow: this.powers.slow > 0 ? POWER.slowFactor : 1,
      onBanner: (text) => this.emitBanner(text),
      reducedMotion: this.reducedMotion,
    });
    this.mechs.applyFields(dt, this.obstacles);

    // Move world, then resolve collisions.
    this.moveObstacles(dt);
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
      case 'BL':
        if (this.mechs.startBlackout(MECH.blackout.duration, false, 1.0)) {
          this.emitBanner('LIGHTS OUT');
          return true;
        }
        return false;
      case 'GW':
        this.mechs.spawnGW(clamp(px, 120, W - 120));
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
      // Combo: near misses in a row, reset after 4 s without one.
      if (this.time - this.lastNearMissTime <= JUICE.comboWindow) this.combo++;
      else this.combo = 1;
      this.lastNearMissTime = this.time;
      if (!this.reducedMotion) {
        this.particles.emit({
          count: JUICE.nearMissSparks,
          x: clamp(p.x, left, right),
          y: p.y + 3,
          speedMin: 30,
          speedMax: 150,
          lifeMin: 0.14,
          lifeMax: 0.28,
          sizeMin: 1.6,
          sizeMax: 3.2,
          colors: NEAR_MISS_COLORS,
          shape: 'spark',
          angle: Math.PI / 2,
          spread: 2.6,
          drag: 3.2,
          gravity: 70,
          alpha: 0.95,
        });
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

  private addCampaignBlock(x: number, speed: number, w = 64, h = 44, vx = 0, free = true): void {
    const o: Obstacle = {
      id: this.nextObstacleId++,
      kind: 'block',
      x: clamp(x, w / 2 + 8, FIELD_WIDTH - w / 2 - 8),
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

  private freeBlock(x: number, speed: number, w = 64, h = 44, vx = 0): void {
    this.addCampaignBlock(x, speed, w, h, vx, true);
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

  private updateStreamQueue(_dt: number, _W: number): void {
    while (this.streamQueue.length > 0 && this.streamQueue[0].at <= this.time) {
      const item = this.streamQueue.shift();
      if (!item) break;
      if (this.obstacles.length + this.mechs.hazardCost() >= DIFFICULTY.maxHazards) continue;
      this.freeBlock(item.x, item.speed, 64, 44, item.vx);
    }
  }

  private spawnPairAt(centre: number, gap: number, speed: number, _gauntlet: boolean): void {
    const w = 88;
    const h = 48;
    const c = clamp(centre, gap / 2 + w + 8, FIELD_WIDTH - gap / 2 - w - 8);
    this.addCampaignBlock(c - gap / 2 - w / 2, speed, w, h, 0, true);
    this.addCampaignBlock(c + gap / 2 + w / 2, speed, w, h, 0, true);
  }

  private spawnCorridor(centre: number, gap: number, blocks: number, speed: number): void {
    const h = 46;
    const y = -h / 2 - 24;
    const left = Math.max(0, centre - gap / 2);
    const right = Math.min(FIELD_WIDTH, centre + gap / 2);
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
    addSide(right, FIELD_WIDTH, rightBlocks);
  }

  private pickZoneX(): number {
    for (let i = 0; i < 10; i++) {
      const x = Math.random() < 0.5 ? rand(160, 340) : rand(660, 840);
      const clearWell = !this.mechs.wells.some((w) => Math.abs(x - w.x) <= MECH.well.radius + MECH.zone.width / 2 + 20);
      const clearFan = !this.mechs.fans.some((f) => Math.abs(x - f.x) <= MECH.fan.safe + MECH.zone.width / 2);
      if (clearWell && clearFan) return x;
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
    if (g && this.time >= g.start) {
      const rel = this.time - g.start;
      if (!g.active) {
        g.active = true;
        // Clean slate for the scripted waves: random spawns stop and the field is cleared.
        this.obstacles.length = 0;
        this.powerTokens.length = 0;
        this.streamQueue.length = 0;
        this.mechs.clearAll();
        this.mechs.endBlackout();
        g.wave = 1;
        this.emitBanner('GAUNTLET');
        this.onEvent({ type: 'gauntlet', wave: 1 });
      }
      if (!g.done && rel < g.def.window) {
        for (let i = 0; i < g.def.entries.length; i++) {
          if (g.fired[i]) continue;
          const e = g.def.entries[i];
          const lead = e.code === 'SZ' ? MECH.zone.warn : e.code === 'GW' ? MECH.well.warn : e.code === 'BL' ? 1.0 : 0;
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
        this.mechs.endBlackout();
      }
      this.updateCampaignPickups(dt, false);
      return;
    }

    // Scheduled blackouts: one 3.0 s at t=16 on Level 16; 15-18 and 45-48 on Level 28.
    if (L.id === 16) {
      if (this.soloBlFired < 1 && this.time >= 15.0) {
        this.soloBlFired = 1;
        if (this.mechs.startBlackout(MECH.blackout.duration, false, 1.0)) this.emitBanner('LIGHTS OUT');
      }
    } else if (L.id === 28) {
      const times = [14.0, 44.0];
      while (this.soloBlFired < times.length && this.time >= times[this.soloBlFired]) {
        if (this.mechs.startBlackout(MECH.blackout.duration, false, 1.0)) this.emitBanner('LIGHTS OUT');
        this.soloBlFired++;
      }
      // Level 28: a gravity well every 8 s.
      if (this.time >= this.nextGwAt) {
        this.nextGwAt += 8;
        if (this.mechs.wells.length === 0 && !this.mechs.fanBusy()) {
          this.gwUsed++;
          this.mechs.spawnGW(rand(200, 800));
        }
      }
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
      case 'BL':
        if (this.mechs.startBlackout(e.duration, true, 1.0)) this.emitBanner('LIGHTS OUT');
        break;
      case 'FS':
        for (let i = 0; i < e.count; i++) {
          if (i === 0) this.freeBlock(e.lane, speed);
          else this.streamQueue.push({ at: this.time + e.spacing * i, x: e.lane, vx: 0, speed });
        }
        break;
      case 'GW':
        this.mechs.spawnGW(e.centre, { active: e.active, gauntlet: true });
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
        this.mechs.spawnSZ(e.x, e.width, { warn: MECH.zone.warn, active: e.duration, gauntlet: true });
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
      case 'GW': {
        if (this.mechs.wells.length === 0 && this.gwUsed === 0) {
          this.gwUsed = 1;
          this.mechs.spawnGW(rand(260, 740));
        }
        if (this.availableRoom() >= 1) this.freeBlock(this.pickFreeX(L, 64), speed);
        return this.mechs.wells.length > 0;
      }
      case 'FN': {
        if (
          this.mechs.fans.length === 0 &&
          this.time - this.lastFanAt >= 6 &&
          this.mechs.lasers.length === 0 &&
          this.mechs.wells.length === 0 &&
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

  private tryRandomBlackout(L: LevelDef): boolean {
    if (!L.allowed.includes('BL')) return false;
    if (L.id === 16 || L.id === 28 || L.id === 20 || L.id === 10) return false;
    if (this.mechs.blackout.state !== 'off') return false;
    if (this.time < 10 || this.mechs.blackoutsStarted >= 2) return false;
    if (this.time - this.mechs.lastBlackoutEnd < 12) return false;
    if (this.mechs.fanBusy() || this.mechs.laserBusy()) return false;
    if (Math.random() >= 0.08) return false;
    if (!this.mechs.startBlackout(MECH.blackout.duration, false, 1.0)) return false;
    this.emitBanner('LIGHTS OUT');
    return true;
  }

  private candidateCodes(L: LevelDef): LevelCode[] {
    const out: LevelCode[] = [];
    const fan = this.mechs.fanBusy();
    const inFanLanes = L.id >= 22 && fan;
    const fanSafe: readonly LevelCode[] = ['SG', 'PR', 'BN', 'FS', 'SP'];
    const sz = this.mechs.zones.length > 0;
    const ls = this.mechs.lasers.length > 0;
    const well = this.mechs.wells.length > 0;
    const bl = this.mechs.blackout.state !== 'off';
    const wallCodes: readonly LevelCode[] = ['WG', 'DG', 'ST', 'DR', 'MG', 'CG', 'MF', 'FN', 'GW', 'LS'];
    for (const raw of L.allowed) {
      const code = raw;
      if (code === 'GT') continue;
      if (L.id === 2 && code === 'SG') continue;
      if (L.id === 13) {
        if (code === 'MG' && this.altGapMech !== 'MG') continue;
        if (code === 'CG' && this.altGapMech !== 'CG') continue;
      }
      if (L.id === 27 && code === 'SG') continue;
      if (L.id === 28 && (code === 'GW' || code === 'FN')) continue;
      if (inFanLanes && !fanSafe.includes(code)) continue;
      if (ls && !(code === 'SG' || code === 'PR')) continue;
      if (sz && wallCodes.includes(code)) continue;
      if (well && (code === 'GW' || code === 'FN')) continue;
      if (
        fan &&
        (code === 'FN' || code === 'LS' || code === 'GW' || code === 'MG' || code === 'CG' || code === 'MF' ||
          code === 'WG' || code === 'DG' || code === 'ST' || code === 'DR' || code === 'BL')
      ) {
        continue;
      }
      if (bl && ['BN', 'SP', 'HM', 'GW', 'FN', 'LS', 'BL'].includes(code)) continue;
      if (code === 'BN' && this.mechs.bouncers.length >= 2) continue;
      if (code === 'SP' && (this.mechs.splitters.length >= 2 || well)) continue;
      if (code === 'HM' && (this.mechs.homings.length >= 1 || bl || fan || ls)) continue;
      if (
        code === 'LS' &&
        (ls || this.mechs.laserCooldown > 0 || this.mechs.walls.length > 0 || bl || fan || well || sz)
      ) {
        continue;
      }
      if (code === 'MG' && (this.time - this.lastMGAt < 1.2 || ls || fan || bl)) continue;
      if (code === 'CG' && (ls || fan || bl || well)) continue;
      if (code === 'GW' && (well || fan || bl || (L.id === 26 && this.gwUsed >= 1))) continue;
      if (code === 'FN' && (fan || ls || well || bl || sz || (L.id === 26 && this.fnUsed >= 1))) continue;
      if (code === 'SZ' && (sz || fan || well || (L.id === 26 && this.szUsed >= 1))) continue;
      if (code === 'MF' && (ls || fan || well || (L.id === 26 && this.mfUsed >= 1))) continue;
      if (code === 'BL' && (bl || (L.id === 26 && this.mechs.blackoutsStarted >= 2))) continue;
      out.push(code);
    }
    return out;
  }

  private spawnRandom(L: LevelDef): boolean {
    if (this.tryRandomBlackout(L)) return true;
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
        if (
          this.mechs.walls.length > 0 ||
          this.mechs.fanBusy() ||
          this.mechs.wells.length > 0 ||
          this.mechs.blackout.state !== 'off'
        ) {
          return false;
        }
        this.mechs.spawnLS(Math.random() < 0.5 ? 'left' : 'right', {
          warn: MECH.laser.warn,
          sweep: MECH.laser.crossing,
        });
        this.emitBanner('LASER INCOMING');
        return true;
      }
      case 'SP': {
        if (this.availableRoom() < 2 || this.mechs.splitters.length >= 2 || this.mechs.wells.length > 0) return false;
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
      case 'GW': {
        if (
          this.availableRoom() < 1 ||
          this.mechs.wells.length > 0 ||
          this.mechs.fanBusy() ||
          this.mechs.blackout.state !== 'off'
        ) {
          return false;
        }
        if (L.id === 26 && this.gwUsed >= 1) return false;
        this.gwUsed++;
        this.mechs.spawnGW(rand(220, 780));
        return true;
      }
      case 'FN': {
        if (L.id === 26 && this.fnUsed >= 1) return false;
        if (this.availableRoom() < 1 || this.mechs.fans.length > 0 || this.mechs.fanClear > 0) return false;
        if (
          this.mechs.lasers.length > 0 ||
          this.mechs.wells.length > 0 ||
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
        if (this.mechs.lasers.length > 0 || this.mechs.fans.length > 0 || this.mechs.wells.length > 0) return false;
        if (L.id === 26 && this.mfUsed >= 1) return false;
        this.spawnMirrorWall(L, speed, MECH.mirror.preview, MECH.mirror.flipTime);
        return true;
      }
      case 'BL': {
        if (this.mechs.blackout.state !== 'off') return false;
        if (this.mechs.blackoutsStarted >= 2 || this.time < 10) return false;
        if (this.time - this.mechs.lastBlackoutEnd < 12) return false;
        if (this.mechs.fanBusy() || this.mechs.laserBusy()) return false;
        if (!this.mechs.startBlackout(MECH.blackout.duration, false, 1.0)) return false;
        this.emitBanner('LIGHTS OUT');
        return true;
      }
      case 'SZ': {
        if (L.id === 26 && this.szUsed >= 1) return false;
        if (
          this.availableRoom() < 1 ||
          this.mechs.zones.length > 0 ||
          this.mechs.fans.length > 0 ||
          this.mechs.wells.length > 0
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

  /** DEEP REDLINE: new mechanics join Infinite after 240 s, in spec order. */
  private updateDeepMechanics(dt: number, W: number): void {
    if (this.time < DIFFICULTY.deepStart) return;
    this.deepMechTimer -= dt;
    if (this.deepMechTimer > 0) return;
    this.deepMechTimer = 7.5;
    const unlocked = ['BN', 'LS', 'SP', 'HM', 'GW', 'FN', 'MF', 'SZ'].filter((code) =>
      deepMechanicActive(code, this.time),
    );
    if (unlocked.length === 0) return;
    const code = unlocked[Math.floor(Math.random() * unlocked.length)];
    const speed = speedFor(this.time);
    const room = DIFFICULTY.maxHazards - this.obstacles.length - this.mechs.hazardCost();
    const fan = this.mechs.fanBusy();
    if (room < 1) return;
    switch (code) {
      case 'BN':
        if (this.mechs.bouncers.length < 2 && !fan && this.mechs.blackout.state === 'off') {
          this.mechs.spawnBN(rand(120, W - 120), speed);
        }
        break;
      case 'LS':
        if (this.mechs.lasers.length === 0 && this.mechs.laserCooldown <= 0 && this.mechs.walls.length === 0 && !fan) {
          this.mechs.spawnLS(Math.random() < 0.5 ? 'left' : 'right', {
            warn: MECH.laser.warn,
            sweep: MECH.laser.crossing,
          });
        }
        break;
      case 'SP':
        if (room >= 2 && this.mechs.splitters.length < 2 && this.mechs.wells.length === 0) {
          this.mechs.spawnSP(rand(160, W - 160), speed);
        }
        break;
      case 'HM':
        if (this.mechs.homings.length < 1 && this.mechs.lasers.length === 0 && this.mechs.wells.length === 0) {
          this.mechs.spawnHM(clamp(this.player.x + rand(-260, 260), 60, W - 60), speed);
        }
        break;
      case 'GW':
        if (this.mechs.wells.length === 0 && !fan && this.mechs.blackout.state === 'off') {
          this.mechs.spawnGW(rand(160, W - 160));
        }
        break;
      case 'FN':
        if (
          this.mechs.fans.length === 0 &&
          this.mechs.fanClear <= 0 &&
          this.mechs.lasers.length === 0 &&
          this.mechs.wells.length === 0 &&
          this.mechs.zones.length === 0
        ) {
          this.mechs.spawnFN(clamp(rand(470, 530), 360, Math.max(361, W - 360)));
        }
        break;
      case 'MF':
        if (this.mechs.lasers.length === 0 && !fan && this.mechs.wells.length === 0 && this.mechs.mirrorCooldown <= 0) {
          this.mechs.mirrorCooldown = MECH.mirror.cooldown;
          const gap = 240;
          const c = rand(gap / 2 + 60, W - gap / 2 - 60);
          this.mechs.spawnMF([{ centre: c, width: gap }], speed, MECH.mirror.preview, MECH.mirror.flipTime);
        }
        break;
      case 'SZ':
        if (this.mechs.zones.length === 0 && !fan && this.mechs.wells.length === 0) {
          const x =
            Math.random() < 0.5
              ? rand(110, Math.max(111, W * 0.34))
              : rand(Math.min(W - 111, W * 0.66), Math.max(112, W - 110));
          this.mechs.spawnSZ(x, MECH.zone.width);
        }
        break;
    }
  }

  private moveObstacles(dt: number): void {
    const W = this.world.width;
    const pad = 8;
    // Slow-Mo: hazards fall at 60% speed, including the ones already on screen.
    const slow = this.powers.slow > 0 ? POWER.slowFactor : 1;
    for (const o of this.obstacles) {
      // Campaign Speed Zones: free hazards inside fall at 1.35x.
      const zone = this.campaign ? this.mechs.speedFactor(o) : 1;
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
      } else if (o.pullVx) {
        o.x = clamp(o.x + o.pullVx * dt, o.w / 2 + 4, W - o.w / 2 - 4);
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
        this.addFloater(q.x, q.y - 14, 'SHIELD', 34, '255,214,102', 1.0, -46);
        this.pickupFx(q.x, q.y, true);
        this.onEvent({ type: 'pickup', kind: 'shield' });
      } else {
        const points = (this.campaign ? CAMPAIGN_SCORING.star : SCORING.bonusPoints) * this.scoreMultiplier();
        this.addScore(points);
        this.addFloater(
          q.x,
          q.y - 14,
          `+${Math.round(points)}`,
          40,
          this.feverTime > 0 ? '255,170,220' : '255,224,130',
          1.05,
          -54,
        );
        this.pickupFx(q.x, q.y, false);
        this.onEvent({ type: 'pickup', kind: 'bonus' });
      }
    }

    // Power tokens: reach 38 units. A locked protective token stays on the field.
    for (let i = this.powerTokens.length - 1; i >= 0; i--) {
      const t = this.powerTokens[i];
      const dx = t.x - p.x;
      const dy = t.y - p.y;
      if (dx * dx + dy * dy > POWER.reach * POWER.reach) continue;
      if ((t.kind === 'slow' || t.kind === 'ghost') && this.protectLock > 0) continue;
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

  /** Apply a collected power. Bomb is instant; the others fill their slot. */
  private applyPower(kind: PowerKind): void {
    const p = this.player;
    p.pulse = 1;
    // Campaign: collecting any power token pays 100 x m(L).
    if (this.campaign) this.addScore(CAMPAIGN_SCORING.token * this.scoreMultiplier());
    if (kind === 'bomb') {
      let cleared = this.obstacles.length;
      const mechCleared = this.mechs.clearAll();
      cleared += mechCleared;
      const points = this.campaign
        ? cleared * CAMPAIGN_SCORING.bombPerHazard
        : Math.min(POWER.bombMaxPoints, cleared * POWER.bombPoints);
      this.obstacles.length = 0;
      if (points > 0) this.addScore(points * this.scoreMultiplier());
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
            : POWER.doubleDuration;
    // A new Ghost token starts a fresh "one Ghost" count; refreshing during Ghost keeps it.
    if (kind === 'ghost' && this.powers.ghost <= 0) {
      this.ghostPasses = 0;
      this.ghostTouched.clear();
      this.ghostMechTouched.clear();
    }
    // A new token of the same slot replaces it and refreshes the timer.
    this.powers[kind] = duration;
    this.powerFx(p.x, p.y, kind);
    this.onEvent({ type: 'power', kind, duration });
  }

  private powerFx(x: number, y: number, kind: PowerKind): void {
    if (this.reducedMotion) return;
    const rgb = POWER_COLORS[kind];
    this.particles.ring(x, y, 18, 300, 0.34, 6, rgb);
    this.particles.emit({
      count: 14,
      x,
      y,
      speedMin: 70,
      speedMax: 260,
      lifeMin: 0.2,
      lifeMax: 0.34,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: [rgb, '255,255,255'],
      drag: 2.6,
    });
  }

  private bombFx(x: number, y: number): void {
    if (this.reducedMotion) return;
    this.shake = Math.max(this.shake, 8);
    this.particles.ring(x, y, 20, 620, 0.36, 10, '255,46,136');
    this.particles.ring(x, y, 10, 420, 0.3, 6, '255,255,255');
    this.particles.emit({
      count: 30,
      x,
      y,
      speedMin: 120,
      speedMax: 520,
      lifeMin: 0.22,
      lifeMax: 0.38,
      sizeMin: 2,
      sizeMax: 6,
      colors: ['255,46,136', '255,255,255', '255,138,0'],
      drag: 2.4,
    });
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

  private die(obstacle: { x: number; y: number; w: number; h: number }): void {
    const p = this.player;
    p.alive = false;
    this.mode = 'dying';
    this.shieldTime = 0;
    this.feverTime = 0;
    this.graceTime = 0;
    this.mercyTime = 0;
    this.powers = { slow: 0, ghost: 0, magnet: 0, double: 0 };
    this.protectLock = 0;
    this.combo = 0;

    if (this.reducedMotion) {
      // No particles, no flash, no shake.
      this.onEvent({ type: 'death' });
      return;
    }

    this.shake = 24;
    this.flash = 0.9;
    this.flashRgb = '255,45,85';

    const trail = this.skin.trail;
    this.particles.emit({
      count: 48,
      x: p.x,
      y: p.y,
      speedMin: 60,
      speedMax: 580,
      lifeMin: 0.35,
      lifeMax: 1.05,
      sizeMin: 2.5,
      sizeMax: 8,
      colors: [...trail, '255,255,255'],
      drag: 2.4,
      gravity: 150,
    });
    this.particles.emit({
      count: 14,
      x: p.x,
      y: p.y,
      speedMin: 120,
      speedMax: 540,
      lifeMin: 0.4,
      lifeMax: 0.95,
      sizeMin: 5,
      sizeMax: 12,
      colors: [...trail],
      shape: 'shard',
      drag: 1.6,
      gravity: 280,
      rotSpeed: 10,
    });
    this.particles.emit({
      count: 16,
      x: p.x,
      y: p.y,
      speedMin: 90,
      speedMax: 440,
      lifeMin: 0.3,
      lifeMax: 0.8,
      sizeMin: 2,
      sizeMax: 6,
      colors: ['255,45,85', '255,107,129', '255,143,163'],
      drag: 2.2,
      gravity: 190,
    });
    this.particles.ring(p.x, p.y, 16, 420, 0.55, 10, trail[0]);
    this.particles.ring(p.x, p.y, 8, 260, 0.75, 6, '255,45,85');

    // Impact sparks at the contact point.
    const ix = clamp(p.x, obstacle.x - obstacle.w / 2, obstacle.x + obstacle.w / 2);
    const iy = clamp(p.y, obstacle.y - obstacle.h / 2, obstacle.y + obstacle.h / 2);
    this.particles.emit({
      count: 20,
      x: ix,
      y: iy,
      speedMin: 110,
      speedMax: 480,
      lifeMin: 0.25,
      lifeMax: 0.62,
      sizeMin: 2,
      sizeMax: 5,
      colors: ['255,107,129', '255,197,61', '255,255,255'],
      shape: 'spark',
      drag: 2.6,
    });

    this.onEvent({ type: 'death' });
  }

  private smashFx(o: { x: number; y: number; w: number; h: number }): void {
    this.addFloater(
      o.x,
      o.y - 10,
      `+${Math.round(SCORING.smashPoints * this.scoreMultiplier())}`,
      26,
      '255,214,102',
      0.72,
      -34,
    );
    if (this.reducedMotion) return;
    this.shake = Math.max(this.shake, 9);
    const count = clamp(Math.round((o.w + o.h) / 20), 12, 28);
    this.particles.emit({
      count,
      x: o.x,
      y: o.y,
      speedMin: 70,
      speedMax: 430,
      lifeMin: 0.24,
      lifeMax: 0.38,
      sizeMin: 2,
      sizeMax: 6.5,
      colors: ['255,45,85', '255,107,129', '255,197,61', '255,255,255'],
      drag: 2.4,
      gravity: 170,
      offset: Math.min(o.w, o.h) * 0.32,
    });
    this.particles.emit({
      count: 6,
      x: o.x,
      y: o.y,
      speedMin: 130,
      speedMax: 380,
      lifeMin: 0.22,
      lifeMax: 0.38,
      sizeMin: 4,
      sizeMax: 8,
      colors: ['255,107,129', '255,197,61'],
      shape: 'shard',
      drag: 1.8,
      gravity: 230,
      rotSpeed: 9,
    });
    // Confetti pop: about 24 coloured pieces, each under 400 ms.
    this.particles.emit({
      count: JUICE.smashConfettiCount,
      x: o.x,
      y: o.y,
      speedMin: 90,
      speedMax: 340,
      lifeMin: JUICE.smashConfettiLifeMin,
      lifeMax: JUICE.smashConfettiLifeMax,
      sizeMin: 4.5,
      sizeMax: 7.5,
      colors: CONFETTI_COLORS,
      shape: 'confetti',
      angle: -Math.PI / 2,
      spread: Math.PI,
      drag: 2,
      gravity: 210,
      biasY: -40,
      rotSpeed: 13,
      alpha: 0.95,
    });
    this.particles.ring(o.x, o.y, Math.max(o.w, o.h) * 0.32, 340, 0.36, 7, '255,197,61');
  }

  private pickupFx(x: number, y: number, shield: boolean): void {
    if (this.reducedMotion) return;
    this.shake = Math.max(this.shake, 4);
    // A very soft gold tint, well under the 3-per-second flash limit.
    this.flash = Math.max(this.flash, shield ? 0.12 : 0.08);
    this.flashRgb = '255,197,61';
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
    this.particles.emit({
      count: 1,
      x: p.x + rand(-r * 0.45, r * 0.45),
      y: p.y + rand(-r * 0.2, r * 0.55),
      speedMin: 6,
      speedMax: 34,
      lifeMin: 0.26,
      lifeMax: 0.38,
      sizeMin: sparkle ? 2.8 : 2.2,
      sizeMax: sparkle ? 4.6 : 4.8,
      colors: sparkle ? ['255,255,255', '255,243,196'] : this.skin.trail,
      shape: sparkle ? 'sparkle' : 'dot',
      drag: 2.2,
      alpha: sparkle ? 0.9 : 0.7,
      biasY: 62,
      // Volt adds a zigzag to its trail (skipped with Reduce Motion, which exits above).
      biasX: -this.playerVx * 0.07 + (this.skin.style === 'volt' ? Math.sin(this.time * 26) * 26 : 0),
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
