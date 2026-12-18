/** Lightweight particle system for trails, sparks, shards and shockwaves. */

import { TUNING } from './config';
import { lowFxParticleLimit } from './lowFx';
import { JUICE_PASS } from './juice';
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
  /** Reused particle records so bursts do not allocate a new object per particle. */
  private readonly pool: Particle[] = [];
  /** Cached `rgb(...)` fill strings keyed by the colour triplet. */
  private readonly fills = new Map<string, string>();
  /** Emission budget multiplier, 1 normally and lower during heavy gauntlet phases. */
  private budget = 1;
  /** Calm Play: no particle bursts; static rings still draw. */
  private calm = false;
  /** PASS K item 6: low-end mode caps live particles without touching calm. */
  private lowFx = false;

  get density(): number {
    return this.budget;
  }

  /** Current active particle limit after density and low-end caps. */
  get maxActive(): number {
    return this.limitFor(this.budget);
  }

  get isLowFx(): boolean {
    return this.lowFx;
  }

  private limitFor(budget: number): number {
    return lowFxParticleLimit(TUNING.maxParticles * budget, this.lowFx);
  }

  /** Lower the particle budget during heavy phases without changing the visual style. */
  setDensity(factor: number): void {
    const next = Math.max(0.35, Math.min(1, Number.isFinite(factor) ? factor : 1));
    const prevLimit = this.limitFor(this.budget);
    if (next === this.budget) {
      if (this.items.length > prevLimit) this.dropOldest(this.items.length - prevLimit);
      return;
    }
    this.budget = next;
    const limit = this.limitFor(next);
    if (this.items.length > limit) this.dropOldest(this.items.length - limit);
  }

  /** Low-end mode caps the live count at 60 while keeping any lower current count. */
  setLowFx(value: boolean): void {
    this.lowFx = Boolean(value);
    const limit = this.limitFor(this.budget);
    if (this.items.length > limit) this.dropOldest(this.items.length - limit);
  }

  setCalm(value: boolean): void {
    this.calm = Boolean(value);
    if (this.calm) this.items.length = 0;
  }

  get isCalm(): boolean {
    return this.calm;
  }

  clear(): void {
    for (const p of this.items) this.release(p);
    this.items.length = 0;
  }

  private fillFor(rgb: string): string {
    let fill = this.fills.get(rgb);
    if (!fill) {
      fill = `rgb(${rgb})`;
      this.fills.set(rgb, fill);
    }
    return fill;
  }

  private acquire(): Particle {
    return this.pool.pop() ?? ({} as Particle);
  }

  private release(p: Particle): void {
    if (this.pool.length < 512) this.pool.push(p);
  }

  private dropOldest(count: number): void {
    if (count <= 0) return;
    for (let i = 0; i < count; i++) this.release(this.items[i]);
    this.items.copyWithin(0, count);
    this.items.length -= count;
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
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const p = this.acquire();
      p.shape = shape;
      p.x = opts.x + cosA * offset;
      p.y = opts.y + sinA * offset;
      p.vx = cosA * speed + (opts.biasX ?? 0);
      p.vy = sinA * speed + (opts.biasY ?? 0);
      p.life = life;
      p.maxLife = life;
      p.size = rand(opts.sizeMin, opts.sizeMax);
      p.grow = opts.grow ?? 0;
      p.drag = opts.drag ?? 2.2;
      p.gravity = opts.gravity ?? 0;
      p.alpha = opts.alpha ?? 1;
      p.rot = rand(0, TAU);
      p.vr = shape === 'shard' || shape === 'confetti' ? rand(-1, 1) * (opts.rotSpeed ?? 6) : shape === 'sparkle' ? rand(-1, 1) * 2 : 0;
      p.width = 0;
      p.rgb = rgb;
      p.fill = this.fillFor(rgb);
      this.push(p);
    }
  }

  ring(x: number, y: number, startRadius: number, grow: number, life: number, width: number, rgb: string, alpha = 1): void {
    const p = this.acquire();
    p.shape = 'ring';
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.life = life;
    p.maxLife = life;
    p.size = startRadius;
    p.grow = grow;
    p.drag = 0;
    p.gravity = 0;
    p.alpha = alpha;
    p.rot = 0;
    p.vr = 0;
    p.width = width;
    p.rgb = rgb;
    p.fill = this.fillFor(rgb);
    this.push(p);
  }

  update(dt: number): void {
    const items = this.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.release(p);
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

  private dropOldestConfetti(): void {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].shape !== 'confetti') continue;
      this.release(this.items[i]);
      this.items.splice(i, 1);
      return;
    }
  }

  private push(p: Particle): void {
    if (p.shape === 'confetti') {
      const maxLife = Math.min(JUICE_PASS.confetti.maxLife, 1.19);
      p.life = Math.min(p.life, maxLife);
      p.maxLife = Math.min(p.maxLife, maxLife);
      let confetti = 0;
      for (const item of this.items) if (item.shape === 'confetti') confetti++;
      while (confetti >= JUICE_PASS.confetti.max) {
        this.dropOldestConfetti();
        confetti--;
      }
    }
    const limit = this.limitFor(this.budget);
    if (this.items.length >= limit) {
      // Recycle the oldest particle(s) to keep the frame cost bounded.
      this.dropOldest(this.items.length - limit + 1);
    }
    this.items.push(p);
  }
}
