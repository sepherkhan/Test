/**
 * Game simulation: player, obstacles, pickups, collisions, difficulty and effects.
 * No DOM access and no rendering here — the engine only mutates its own state.
 */

import { PICKUP, PLAYER, SCORING, SHIELD, TUNING, WORLD_HEIGHT } from './config';
import { circleHitsRect, clamp, rand, smoothFactor, TAU } from './math';
import { ParticleSystem } from './particles';
import { Spawner, intervalFor, levelFor, speedFor } from './spawner';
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

const CYAN = ['34,211,238', '56,189,248', '125,211,252'];
const GOLD = ['255,197,61', '255,214,102', '255,243,196'];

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

  /** Screen shake magnitude in world units. */
  shake = 0;
  /** Flash strength 0..1 and its colour as "r, g, b". */
  flash = 0;
  flashRgb = '255,45,85';

  private playerVx = 0;
  private bottomOffset: number = PLAYER.restOffset;
  private spawner = new Spawner();
  private spawnTimer = 0;
  private bonusTimer = 0;
  private shieldTimer = 0;
  private trailTimer = 0;
  private nextPickupId = 1;
  private onEvent: (event: GameEvent) => void;
  private reducedMotion = false;

  constructor(options: EngineOptions = {}) {
    this.onEvent = options.onEvent ?? (() => undefined);
    this.reducedMotion = options.reducedMotion ?? false;
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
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

    // Spawn flourish.
    this.particles.ring(p.x, p.y, p.radius * 0.8, 260, 0.5, 7, '125,211,252');
    this.particles.emit({
      count: 18,
      x: p.x,
      y: p.y,
      speedMin: 70,
      speedMax: 280,
      lifeMin: 0.25,
      lifeMax: 0.55,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: CYAN,
      drag: 2.6,
    });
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
    this.flash = Math.max(0, this.flash - dt * 3.2);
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

    // Difficulty level.
    const nextLevel = levelFor(this.time);
    if (nextLevel !== this.level) {
      this.level = nextLevel;
      this.onEvent({ type: 'levelup', level: nextLevel });
      this.addFloater(W / 2, H * 0.34, `LEVEL ${nextLevel}`, 44, '167,139,250', 1.25, -8);
    }

    // Continuous survival score.
    this.score += (SCORING.baseRate + SCORING.ratePerLevel * (this.level - 1)) * dt;

    // Shield countdown.
    if (this.shieldTime > 0) {
      this.shieldTime -= dt;
      if (this.shieldTime <= 0) {
        this.shieldTime = 0;
        this.shieldExpiredFx();
        this.onEvent({ type: 'shield-end' });
      }
    }

    // Player steering.
    const minX = p.radius + PLAYER.sidePadding;
    const maxX = W - p.radius - PLAYER.sidePadding;
    const prevX = p.x;
    if (control.axis !== 0) {
      const speed = (W / PLAYER.crossSeconds) * (control.fast ? PLAYER.buttonBoost : 1);
      p.x += control.axis * speed * dt;
    } else if (control.dragTargetX !== null) {
      const target = clamp(control.dragTargetX, minX, maxX);
      p.x += (target - p.x) * smoothFactor(PLAYER.dragFollow, dt);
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
    const hitR = p.radius * PLAYER.hitScale;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (!circleHitsRect(p.x, p.y, hitR, o.x - o.w / 2, o.y - o.h / 2, o.w, o.h)) continue;
      if (this.shieldTime > 0) {
        this.obstacles.splice(i, 1);
        this.score += SCORING.smashPoints;
        this.smashFx(o);
        this.onEvent({ type: 'smash' });
      } else {
        this.die(o);
        return;
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const q = this.pickups[i];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const reach = p.radius + q.radius * PICKUP.grabScale;
      if (dx * dx + dy * dy > reach * reach) continue;
      this.pickups.splice(i, 1);
      p.pulse = 1;
      if (q.kind === 'shield') {
        this.shieldTime = SHIELD.duration;
        this.addFloater(q.x, q.y - 14, 'SHIELD', 34, '255,214,102', 1.0, -46);
        this.pickupFx(q.x, q.y, true);
        this.onEvent({ type: 'pickup', kind: 'shield' });
      } else {
        this.score += SCORING.bonusPoints;
        this.addFloater(q.x, q.y - 14, `+${SCORING.bonusPoints}`, 40, '255,224,130', 1.05, -54);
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
    this.shake = this.reducedMotion ? 6 : 24;
    this.flash = 0.9;
    this.flashRgb = '255,45,85';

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
      colors: ['165,243,252', '34,211,238', '59,130,246', '255,255,255'],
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
      colors: ['103,232,249', '147,197,253', '224,242,254'],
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
    this.particles.ring(p.x, p.y, 16, 420, 0.55, 10, '165,243,252');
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
    this.shake = Math.max(this.shake, this.reducedMotion ? 3 : 9);
    this.flash = Math.max(this.flash, 0.2);
    this.flashRgb = '255,197,61';
    const count = clamp(Math.round((o.w + o.h) / 20), 12, 28);
    this.particles.emit({
      count,
      x: o.x,
      y: o.y,
      speedMin: 70,
      speedMax: 430,
      lifeMin: 0.3,
      lifeMax: 0.8,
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
      lifeMin: 0.3,
      lifeMax: 0.62,
      sizeMin: 4,
      sizeMax: 8,
      colors: ['255,107,129', '255,197,61'],
      shape: 'shard',
      drag: 1.8,
      gravity: 230,
      rotSpeed: 9,
    });
    this.particles.ring(o.x, o.y, Math.max(o.w, o.h) * 0.32, 320, 0.42, 7, '255,197,61');
    this.addFloater(o.x, o.y - 10, `+${SCORING.smashPoints}`, 26, '255,214,102', 0.72, -34);
  }

  private pickupFx(x: number, y: number, shield: boolean): void {
    this.shake = Math.max(this.shake, this.reducedMotion ? 1.5 : 4);
    this.flash = Math.max(this.flash, shield ? 0.22 : 0.14);
    this.flashRgb = '255,197,61';
    this.particles.emit({
      count: shield ? 30 : 22,
      x,
      y,
      speedMin: 80,
      speedMax: shield ? 420 : 350,
      lifeMin: 0.3,
      lifeMax: 0.8,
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
      lifeMin: 0.3,
      lifeMax: 0.55,
      sizeMin: 2,
      sizeMax: 4,
      colors: ['255,243,196', '255,255,255'],
      shape: 'spark',
      drag: 2.8,
    });
    this.particles.ring(x, y, 14, shield ? 360 : 280, shield ? 0.55 : 0.45, 8, '255,214,102');
    if (shield) this.particles.ring(x, y, 8, 200, 0.6, 5, '165,243,252');
  }

  private shieldExpiredFx(): void {
    const p = this.player;
    this.particles.emit({
      count: 16,
      x: p.x,
      y: p.y,
      speedMin: 60,
      speedMax: 240,
      lifeMin: 0.25,
      lifeMax: 0.55,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: GOLD,
      drag: 2.6,
      offset: p.radius * 1.6,
    });
    this.particles.ring(p.x, p.y, p.radius * SHIELD.radiusScale, 160, 0.35, 5, '255,214,102');
  }

  private emitTrail(): void {
    const p = this.player;
    const r = p.radius;
    this.particles.emit({
      count: 1,
      x: p.x + rand(-r * 0.45, r * 0.45),
      y: p.y + rand(-r * 0.2, r * 0.55),
      speedMin: 6,
      speedMax: 34,
      lifeMin: 0.28,
      lifeMax: 0.5,
      sizeMin: 2.2,
      sizeMax: 4.8,
      colors: CYAN,
      drag: 2.2,
      alpha: 0.7,
      biasY: 62,
      biasX: -this.playerVx * 0.07,
    });
  }

  private addFloater(x: number, y: number, text: string, size: number, rgb: string, life = 0.9, vy = -44): void {
    // Keep labels fully on screen even when an event happens near an edge.
    const margin = size * 2.4;
    const fx = clamp(x, margin, Math.max(margin, this.world.width - margin));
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
