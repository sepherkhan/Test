/** Lightweight particle system for trails, sparks, shards and shockwaves. */

import { TUNING } from './config';
import { clamp, pick, rand, TAU } from './math';
import type { Particle, ParticleShape } from './types';

export interface BurstOptions {
  count: number;
  x: number;
  y: number;
  speedMin: number;
  speedMax: number;
  lifeMin: number;
  lifeMax: number;
  sizeMin: number;
  sizeMax: number;
  /** Colours as "r, g, b" strings. */
  colors: readonly string[];
  shape?: ParticleShape;
  /** Centre direction in radians. Omit for particles flying in all directions. */
  angle?: number | null;
  /** Spread around `angle` in radians (defaults to a full circle). */
  spread?: number;
  drag?: number;
  gravity?: number;
  grow?: number;
  alpha?: number;
  /** Random radial offset applied to the spawn position. */
  offset?: number;
  rotSpeed?: number;
  /** Extra constant drift added to every particle's velocity. */
  biasX?: number;
  biasY?: number;
}

export class ParticleSystem {
  readonly items: Particle[] = [];
  /** Emission budget multiplier, 1 normally and lower during heavy gauntlet phases. */
  private budget = 1;
  /** Calm Play: no particle bursts; static rings still draw. */
  private calm = false;

  get density(): number {
    return this.budget;
  }

  /** Lower the particle budget during heavy phases without changing the visual style. */
  setDensity(factor: number): void {
    const next = Math.max(0.35, Math.min(1, Number.isFinite(factor) ? factor : 1));
    if (next === this.budget) return;
    this.budget = next;
    const limit = Math.max(1, Math.round(TUNING.maxParticles * next));
    if (this.items.length > limit) this.items.splice(0, this.items.length - limit);
  }

  setCalm(value: boolean): void {
    this.calm = Boolean(value);
    if (this.calm) this.items.length = 0;
  }

  get isCalm(): boolean {
    return this.calm;
  }

  clear(): void {
    this.items.length = 0;
  }

  emit(opts: BurstOptions): void {
    if (this.calm) return;
    const shape = opts.shape ?? 'dot';
    const spread = opts.spread ?? TAU;
    const hasAngle = opts.angle !== undefined && opts.angle !== null;
    const baseAngle = opts.angle ?? 0;
    const count =
      opts.count <= 0 ? 0 : Math.max(1, Math.min(opts.count, Math.round(opts.count * this.budget)));
    for (let i = 0; i < count; i++) {
      const a = hasAngle ? baseAngle + rand(-spread / 2, spread / 2) : rand(0, TAU);
      const speed = rand(opts.speedMin, opts.speedMax);
      const offset = opts.offset ? rand(0, opts.offset) : 0;
      const rgb = pick(opts.colors);
      const life = rand(opts.lifeMin, opts.lifeMax);
      this.push({
        shape,
        x: opts.x + Math.cos(a) * offset,
        y: opts.y + Math.sin(a) * offset,
        vx: Math.cos(a) * speed + (opts.biasX ?? 0),
        vy: Math.sin(a) * speed + (opts.biasY ?? 0),
        life,
        maxLife: life,
        size: rand(opts.sizeMin, opts.sizeMax),
        grow: opts.grow ?? 0,
        drag: opts.drag ?? 2.2,
        gravity: opts.gravity ?? 0,
        alpha: opts.alpha ?? 1,
        rot: rand(0, TAU),
        vr: shape === 'shard' || shape === 'confetti' ? rand(-1, 1) * (opts.rotSpeed ?? 6) : shape === 'sparkle' ? rand(-1, 1) * 2 : 0,
        width: 0,
        rgb,
        fill: `rgb(${rgb})`,
      });
    }
  }

  ring(x: number, y: number, startRadius: number, grow: number, life: number, width: number, rgb: string, alpha = 1): void {
    this.push({
      shape: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life,
      maxLife: life,
      size: startRadius,
      grow,
      drag: 0,
      gravity: 0,
      alpha,
      rot: 0,
      vr: 0,
      width,
      rgb,
      fill: `rgb(${rgb})`,
    });
  }

  update(dt: number): void {
    const items = this.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.life -= dt;
      if (p.life <= 0) {
        items[i] = items[items.length - 1];
        items.pop();
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
      p.rot += p.vr * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const p of this.items) {
      const k = p.life / p.maxLife;
      const alpha = clamp(p.alpha * Math.pow(k, 0.8), 0, 1);
      if (alpha < 0.005) continue;
      ctx.globalAlpha = alpha;
      switch (p.shape) {
        case 'dot': {
          ctx.fillStyle = p.fill;
          const r = Math.max(0.3, p.size * (0.35 + 0.65 * k));
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, TAU);
          ctx.fill();
          break;
        }
        case 'spark': {
          ctx.strokeStyle = p.fill;
          ctx.lineWidth = Math.max(0.5, p.size * 0.55 * k + 0.4);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
          ctx.stroke();
          break;
        }
        case 'shard': {
          ctx.fillStyle = p.fill;
          const s = p.size * (0.45 + 0.55 * k);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-s, -s * 0.45, s * 2, s * 0.9);
          ctx.restore();
          break;
        }
        case 'ring': {
          ctx.strokeStyle = p.fill;
          ctx.lineWidth = Math.max(0.6, p.width * k);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, TAU);
          ctx.stroke();
          break;
        }
        case 'confetti': {
          ctx.fillStyle = p.fill;
          const s = p.size * (0.55 + 0.45 * k);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-s * 0.5, -s * 0.32, s, s * 0.64);
          ctx.restore();
          break;
        }
        case 'sparkle': {
          ctx.fillStyle = p.fill;
          const s = Math.max(0.6, p.size * (0.4 + 0.6 * k));
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const rr = i % 2 === 0 ? s : s * 0.32;
            const a = p.rot + (i * Math.PI) / 4;
            const px = p.x + Math.cos(a) * rr;
            const py = p.y + Math.sin(a) * rr;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          break;
        }
      }
    }
    ctx.restore();
  }

  private push(p: Particle): void {
    const limit = Math.max(1, Math.round(TUNING.maxParticles * this.budget));
    if (this.items.length >= limit) {
      // Recycle the oldest particle(s) to keep the frame cost bounded.
      this.items.splice(0, this.items.length - limit + 1);
    }
    this.items.push(p);
  }
}
