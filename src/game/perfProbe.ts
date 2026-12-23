/**
 * Dev-only frame probe behind the existing `?debug` URL flag.
 *
 * Counts rAF frame intervals, update+render work, Canvas 2D draw calls and the
 * live particle/effect counts. Nothing here runs in a production build:
 * DEBUG_URL_HOOKS_ENABLED is false there and the probe stays disabled.
 */

import { DEBUG_URL_HOOKS_ENABLED } from '../config/flags';
import type { GameEngine } from './engine';

export interface PerfSnapshot {
  enabled: boolean;
  frames: number;
  durationMs: number;
  avgFrameMs: number;
  worstFrameMs: number;
  avgWorkMs: number;
  worstWorkMs: number;
  avgDrawCalls: number;
  maxDrawCalls: number;
  drawCallsTotal: number;
  particles: number;
  effects: number;
}

const DRAW_METHODS = [
  'fill',
  'stroke',
  'fillRect',
  'strokeRect',
  'fillText',
  'strokeText',
  'drawImage',
  'putImageData',
] as const;

let patched = false;
let activeProbe: PerfProbe | null = null;

function installDrawCounter(): void {
  if (patched || typeof CanvasRenderingContext2D === 'undefined') return;
  patched = true;
  const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const name of DRAW_METHODS) {
    const original = proto[name];
    if (typeof original !== 'function') continue;
    proto[name] = function (this: CanvasRenderingContext2D, ...args: unknown[]): unknown {
      if (activeProbe) activeProbe.drawCalls++;
      return original.apply(this, args);
    };
  }
}

export class PerfProbe {
  readonly enabled: boolean;
  drawCalls = 0;

  private frames = 0;
  private sumFrame = 0;
  private worstFrame = 0;
  private sumWork = 0;
  private worstWork = 0;
  private sumDraw = 0;
  private maxDraw = 0;
  private drawTotal = 0;
  private particles = 0;
  private effects = 0;
  private startedAt = 0;

  constructor() {
    this.enabled =
      DEBUG_URL_HOOKS_ENABLED &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has('debug');
    if (this.enabled) {
      installDrawCounter();
      activeProbe = this;
      this.startedAt = performance.now();
    }
  }

  reset(): void {
    this.drawCalls = 0;
    this.frames = 0;
    this.sumFrame = 0;
    this.worstFrame = 0;
    this.sumWork = 0;
    this.worstWork = 0;
    this.sumDraw = 0;
    this.maxDraw = 0;
    this.drawTotal = 0;
    this.particles = 0;
    this.effects = 0;
    this.startedAt = performance.now();
  }

  /** Record one rAF frame and reset the draw-call counter for the next one. */
  endFrame(rawDt: number, workMs: number, engine: GameEngine): void {
    if (!this.enabled) return;
    const frameMs = rawDt * 1000;
    if (frameMs > 0) {
      this.frames++;
      this.sumFrame += frameMs;
      if (frameMs > this.worstFrame) this.worstFrame = frameMs;
    }
    this.sumWork += workMs;
    if (workMs > this.worstWork) this.worstWork = workMs;
    const draws = this.drawCalls;
    this.sumDraw += draws;
    this.drawTotal += draws;
    if (draws > this.maxDraw) this.maxDraw = draws;
    this.drawCalls = 0;
    this.particles = engine.particles.items.length;
    this.effects =
      engine.floaters.length +
      engine.starPops.length +
      engine.glows.length +
      engine.comboTrail.length +
      engine.powerTokens.length;
  }

  snapshot(): PerfSnapshot {
    const frames = this.frames;
    return {
      enabled: this.enabled,
      frames,
      durationMs: Math.round(performance.now() - this.startedAt),
      avgFrameMs: frames > 0 ? Math.round((this.sumFrame / frames) * 100) / 100 : 0,
      worstFrameMs: Math.round(this.worstFrame * 100) / 100,
      avgWorkMs: frames > 0 ? Math.round((this.sumWork / frames) * 100) / 100 : 0,
      worstWorkMs: Math.round(this.worstWork * 100) / 100,
      avgDrawCalls: frames > 0 ? Math.round((this.sumDraw / frames) * 100) / 100 : 0,
      maxDrawCalls: this.maxDraw,
      drawCallsTotal: this.drawTotal,
      particles: this.particles,
      effects: this.effects,
    };
  }
}
