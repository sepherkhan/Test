/**
 * Game simulation: player, obstacles, pickups, collisions, difficulty and effects.
 * No DOM access and no rendering here — the engine only mutates its own state.
 */

import { JUICE, PICKUP, PLAYER, SCORING, SHIELD, TUNING, WORLD_HEIGHT } from './config';
import { circleHitsRect, clamp, rand, smoothFactor, TAU } from './math';
import { ParticleSystem } from './particles';
import { Spawner, intervalFor, levelFor, speedFor } from './spawner';
import { getSkin, type SkinDef } from './skins';
import type { ControlState, Floater, GameEvent, Obstacle, Pickup, PickupKind, PlayerView } from './types';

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
  mode: 'running' | 'dying' = 'running';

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

  /** Screen shake magnitude in world units. */
  shake = 0;
  /** Flash strength 0..1 and its colour as "r, g, b". Kept very subtle. */
  flash = 0;
  flashRgb = '255,45,85';

  /** Timestamps of recent near misses, used to open a fever. */
  private nearMissTimes: number[] = [];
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

  /** Start a fresh run in the given layout. */
  reset(layout: WorldLayout): void {
    this.world.width = layout.width;
    this.world.height = layout.height;
    this.bottomOffset = layout.bottomOffset;

    this.obstacles.length = 0;
    this.pickups.length = 0;
    this.floaters.length = 0;
    this.particles.clear();
    this.spawner.reset();

    this.time = 0;
    this.score = 0;
    this.level = 1;
    this.shieldTime = 0;
    this.mode = 'running';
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

    this.spawnTimer = TUNING.firstSpawnDelay;
    this.bonusTimer = TUNING.firstBonusDelay;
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

    // Difficulty level.
    const nextLevel = levelFor(this.time);
    if (nextLevel !== this.level) {
      this.level = nextLevel;
      this.onEvent({ type: 'levelup', level: nextLevel });
      this.addFloater(W / 2, H * 0.34, `LEVEL ${nextLevel}`, 44, '167,139,250', 1.25, -8);
    }

    // Continuous survival score (doubled during a fever).
    this.score += (SCORING.baseRate + SCORING.ratePerLevel * (this.level - 1)) * dt * this.scoreMultiplier();
    this.checkMilestones();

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
      // Keys and pads both steer at 900 units/s: full speed on the next frame.
      p.x += control.axis * PLAYER.padSpeed * dt;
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
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const speed = speedFor(this.time);
      const group = this.spawner.next({
        width: W,
        height: H,
        time: this.time,
        level: this.level,
        speed,
        playerX: p.x,
        existing: this.obstacles,
      });
      if (group.length > 0) {
        for (const o of group) this.obstacles.push(o);
        const base = intervalFor(this.time);
        const jitter = rand(TUNING.intervalJitterMin, TUNING.intervalJitterMax);
        const heavy = group.length > 2 ? 1.14 : 1;
        this.spawnTimer = base * jitter * heavy;
      } else {
        this.spawnTimer = 0.16;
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

    // Move world, then resolve collisions.
    this.moveObstacles(dt);
    this.movePickups(dt);
    this.cull();
    this.collide();
    if (this.player.alive) this.checkNearMisses();
  }

  /** 2x score while the fever window is open. */
  private scoreMultiplier(): number {
    return this.feverTime > 0 ? JUICE.feverMultiplier : 1;
  }

  /** Add score and fire a milestone for every 500-point mark that was crossed. */
  private addScore(points: number): void {
    this.score += points;
    this.checkMilestones();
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
      this.onEvent({ type: 'near-miss' });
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

  private moveObstacles(dt: number): void {
    const W = this.world.width;
    const pad = 8;
    for (const o of this.obstacles) {
      o.y += o.vy * dt;
      o.phase += dt;
      if (o.vx !== 0) {
        o.x += o.vx * dt;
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
    for (const q of this.pickups) {
      q.y += q.vy * dt;
      q.phase += dt;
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
      if (this.shieldTime > 0) {
        this.obstacles.splice(i, 1);
        this.smashes++;
        this.addScore(SCORING.smashPoints * this.scoreMultiplier());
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
        this.addFloater(q.x, q.y - 14, 'SHIELD', 34, '255,214,102', 1.0, -46);
        this.pickupFx(q.x, q.y, true);
        this.onEvent({ type: 'pickup', kind: 'shield' });
      } else {
        const points = SCORING.bonusPoints * this.scoreMultiplier();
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

  private die(obstacle: Obstacle): void {
    const p = this.player;
    p.alive = false;
    this.mode = 'dying';
    this.shieldTime = 0;
    this.feverTime = 0;
    this.graceTime = 0;
    this.mercyTime = 0;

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

  private smashFx(o: Obstacle): void {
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
      biasX: -this.playerVx * 0.07,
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
