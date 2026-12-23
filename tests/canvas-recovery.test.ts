import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  CANVAS_PROBE_FAILURE_LIMIT,
  CANVAS_PROBE_INTERVAL_MS,
  CanvasHealthWatchdog,
  probeCanvas2d,
  releaseCanvas,
} from '../src/game/canvasRecovery';
import { Renderer } from '../src/game/renderer';

function fakeContext(overrides: Record<string, unknown> = {}): CanvasRenderingContext2D {
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  const target: Record<string, unknown> = {
    measureText: (text: string) => ({ width: text.length * 8 }),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern: () => null,
    getLineDash: () => [],
    setTransform: noop,
    clearRect: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    rect: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    clip: noop,
    drawImage: noop,
    setLineDash: noop,
    ...overrides,
  };
  return new Proxy(target, {
    get(t, prop) {
      return prop in t ? t[prop as string] : noop;
    },
    set(t, prop, value) {
      t[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('canvas backing-store release', () => {
  it('sets width and height to 0 before a canvas is dropped', () => {
    const canvas = { width: 64, height: 32 } as unknown as HTMLCanvasElement;
    releaseCanvas(canvas);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(() => releaseCanvas(null)).not.toThrow();

    const stubborn = {
      set width(_value: number) {
        throw new Error('locked');
      },
      set height(_value: number) {
        throw new Error('locked');
      },
    } as unknown as HTMLCanvasElement;
    expect(() => releaseCanvas(stubborn)).not.toThrow();
  });
});

describe('1x1 canvas probe', () => {
  it('reads one pixel from a 1x1 probe canvas and rejects throws or empty data', () => {
    const reads: number[][] = [];
    const ops: string[] = [];
    let pixel: Uint8ClampedArray | null = new Uint8ClampedArray([255, 255, 255, 255]);
    let shouldThrow = false;
    const ctx = fakeContext({
      setTransform: () => ops.push('setTransform'),
      clearRect: () => ops.push('clearRect'),
      fillRect: () => ops.push('fillRect'),
      getImageData: (...args: number[]) => {
        reads.push(args);
        if (shouldThrow) throw new Error('context lost');
        return { data: pixel, width: 1, height: 1 };
      },
    });
    const probe = { width: 9, height: 9, getContext: vi.fn(() => ctx) } as unknown as HTMLCanvasElement;

    expect(probeCanvas2d(probe)).toBe(true);
    expect(probe.width, 'probe width is normalised to 1').toBe(1);
    expect(probe.height, 'probe height is normalised to 1').toBe(1);
    expect(reads).toEqual([[0, 0, 1, 1]]);
    expect(ops).toContain('fillRect');

    pixel = new Uint8ClampedArray([0, 0, 0, 0]);
    expect(probeCanvas2d(probe), 'transparent pixel is a failure').toBe(false);
    pixel = new Uint8ClampedArray(0);
    expect(probeCanvas2d(probe), 'missing pixel data is a failure').toBe(false);
    pixel = null;
    expect(probeCanvas2d(probe), 'null image data is a failure').toBe(false);
    shouldThrow = true;
    expect(probeCanvas2d(probe), 'throwing read is a failure').toBe(false);
    expect(probeCanvas2d(null), 'missing probe is a failure').toBe(false);

    const noContext = { width: 1, height: 1, getContext: () => null } as unknown as HTMLCanvasElement;
    expect(probeCanvas2d(noContext), 'missing 2D context is a failure').toBe(false);
  });
});

describe('CanvasHealthWatchdog', () => {
  it('checks once per second only while live and recovers once after 3 failed reads', () => {
    let reads = 0;
    let recoveries = 0;
    let passes = false;
    const probe = { width: 1, height: 1 } as unknown as HTMLCanvasElement;
    const watchdog = new CanvasHealthWatchdog({
      onRecover: () => {
        recoveries++;
      },
      createProbe: () => probe,
      readProbe: () => {
        reads++;
        return passes;
      },
    });
    expect(watchdog.intervalMs).toBe(CANVAS_PROBE_INTERVAL_MS);
    expect(watchdog.failureLimit).toBe(CANVAS_PROBE_FAILURE_LIMIT);

    watchdog.setLive(false);
    for (let t = 0; t <= 6000; t += 1000) expect(watchdog.tick(t)).toBe(false);
    expect(reads, 'no probe reads outside a live run').toBe(0);

    watchdog.setLive(true);
    expect(watchdog.tick(0), 'first tick only sets the timeline').toBe(false);
    expect(watchdog.tick(500)).toBe(false);
    expect(watchdog.tick(999)).toBe(false);
    expect(reads).toBe(0);

    expect(watchdog.tick(1000)).toBe(true);
    expect(watchdog.consecutiveFailures).toBe(1);
    expect(watchdog.tick(1500)).toBe(false);
    expect(reads).toBe(1);
    expect(watchdog.tick(2000)).toBe(true);
    expect(watchdog.consecutiveFailures).toBe(2);
    expect(recoveries).toBe(0);
    expect(watchdog.tick(3000)).toBe(true);
    expect(recoveries, 'third failed read recovers').toBe(1);

    // A passing probe clears the streak.
    passes = true;
    expect(watchdog.tick(4000)).toBe(true);
    expect(watchdog.consecutiveFailures).toBe(0);

    // Failed reads after the one recovery do not rebuild again in the same run.
    passes = false;
    expect(watchdog.tick(5000)).toBe(true);
    expect(watchdog.tick(6000)).toBe(true);
    expect(watchdog.tick(7000)).toBe(true);
    expect(recoveries).toBe(1);

    // A new live run resets the one-time recovery guard.
    watchdog.setLive(false);
    watchdog.setLive(true);
    expect(watchdog.tick(8000)).toBe(false);
    expect(watchdog.tick(9000)).toBe(true);
    expect(watchdog.tick(10000)).toBe(true);
    expect(watchdog.tick(11000)).toBe(true);
    expect(recoveries, 'new run may recover once more').toBe(2);
    expect(reads).toBe(10);
  });

  it('a passing probe resets two failures in a row', () => {
    let fail = true;
    let recoveries = 0;
    const watchdog = new CanvasHealthWatchdog({
      onRecover: () => {
        recoveries++;
      },
      createProbe: () => ({ width: 1, height: 1 }) as unknown as HTMLCanvasElement,
      readProbe: () => !fail,
    });
    watchdog.setLive(true);
    watchdog.tick(0);
    watchdog.tick(1000);
    watchdog.tick(2000);
    expect(watchdog.consecutiveFailures).toBe(2);
    fail = false;
    watchdog.tick(3000);
    expect(watchdog.consecutiveFailures).toBe(0);
    fail = true;
    watchdog.tick(4000);
    watchdog.tick(5000);
    expect(recoveries).toBe(0);
    watchdog.tick(6000);
    expect(recoveries).toBe(1);
  });

  it('does not crash when the recovery callback throws', () => {
    const watchdog = new CanvasHealthWatchdog({
      onRecover: () => {
        throw new Error('rebuild failed');
      },
      createProbe: () => ({ width: 1, height: 1 }) as unknown as HTMLCanvasElement,
      readProbe: () => false,
    });
    watchdog.setLive(true);
    watchdog.tick(0);
    watchdog.tick(1000);
    watchdog.tick(2000);
    expect(() => watchdog.tick(3000)).not.toThrow();
    expect(watchdog.recoveryUsed).toBe(true);
  });
});

describe('Renderer sprite cache lifecycle', () => {
  it('zeroes evicted and destroyed sprites and rebuilds them on demand', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () {
      return fakeContext();
    } as unknown as (this: HTMLCanvasElement) => CanvasRenderingContext2D);
    const main = document.createElement('canvas');
    main.id = 'game';
    const renderer = new Renderer(main, false);
    renderer.resize(300, 500, 1);
    const internals = renderer as unknown as {
      sprites: Map<string, HTMLCanvasElement>;
      makeSprite: (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => HTMLCanvasElement;
    };
    let draws = 0;
    const make = (key: string) =>
      internals.makeSprite(key, 20, 20, () => {
        draws++;
      });

    const first = make('s0');
    expect(first.width).toBeGreaterThan(0);
    for (let i = 1; i < 64; i++) make(`s${i}`);
    expect(internals.sprites.size).toBe(64);
    expect(first.width, 'oldest sprite is still cached at the cap').toBeGreaterThan(0);

    make('s64');
    expect(internals.sprites.size).toBe(64);
    expect(first.width, 'evicted sprite width is zeroed').toBe(0);
    expect(first.height, 'evicted sprite height is zeroed').toBe(0);

    const rebuilt = make('s0');
    expect(rebuilt).not.toBe(first);
    expect(rebuilt.width).toBeGreaterThan(0);
    expect(rebuilt.height).toBeGreaterThan(0);
    expect(draws).toBe(66);
    expect(internals.sprites.size).toBe(64);

    const live = Array.from(internals.sprites.values());
    renderer.destroy();
    expect(internals.sprites.size).toBe(0);
    for (const canvas of live) {
      expect(canvas.width).toBe(0);
      expect(canvas.height).toBe(0);
    }
  });

  it('adopts a fresh main canvas, clears baked sprites and keeps the old canvas on failure', () => {
    const contexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
    let rejectCanvas: HTMLCanvasElement | null = null;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      if (this === rejectCanvas) return null;
      let ctx = contexts.get(this);
      if (!ctx) {
        ctx = fakeContext();
        contexts.set(this, ctx);
      }
      return ctx;
    } as unknown as (this: HTMLCanvasElement) => CanvasRenderingContext2D);

    const oldCanvas = document.createElement('canvas');
    oldCanvas.id = 'game';
    const renderer = new Renderer(oldCanvas, false);
    renderer.resize(300, 500, 1);
    const internals = renderer as unknown as {
      canvas: HTMLCanvasElement;
      ctx: CanvasRenderingContext2D;
      sprites: Map<string, HTMLCanvasElement>;
      makeSprite: (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => HTMLCanvasElement;
    };
    const sprite = internals.makeSprite('adopt', 20, 20, () => {});
    const oldCtx = internals.ctx;

    const fresh = document.createElement('canvas');
    fresh.id = 'game';
    const freshCtx = fakeContext();
    contexts.set(fresh, freshCtx);
    expect(renderer.adoptCanvas(fresh)).toBe(true);
    expect(internals.canvas).toBe(fresh);
    expect(internals.ctx).toBe(freshCtx);
    expect(oldCtx).not.toBe(freshCtx);
    expect(sprite.width).toBe(0);
    expect(sprite.height).toBe(0);
    expect(internals.sprites.size).toBe(0);

    const bad = document.createElement('canvas');
    rejectCanvas = bad;
    expect(renderer.adoptCanvas(bad)).toBe(false);
    expect(internals.canvas).toBe(fresh);
    expect(internals.ctx).toBe(freshCtx);
  });
});

describe('canvas recovery source guards', () => {
  it('keeps probe reads off the game canvas and never draws the main canvas onto itself', () => {
    const watchdog = readFileSync(path.resolve('src/game/canvasRecovery.ts'), 'utf8');
    const renderer = readFileSync(path.resolve('src/game/renderer.ts'), 'utf8');
    const game = readFileSync(path.resolve('src/game/game.ts'), 'utf8');

    expect(watchdog).toMatch(/getImageData\(0, 0, 1, 1\)/);
    expect(watchdog).toMatch(/releaseCanvas/);
    expect(renderer).not.toMatch(/\bgetImageData\b/);
    expect(game).not.toMatch(/\bgetImageData\b/);
    expect(renderer).not.toMatch(/drawImage\s*\(\s*(?:this\.)?canvas\b/);
    expect(renderer).not.toMatch(/drawImage\s*\(\s*this\.ctx\.canvas\b/);
    expect(game).not.toMatch(/\bdrawImage\s*\(/);
    expect(renderer).toMatch(/adoptCanvas\(/);
    expect(renderer).toMatch(/releaseCanvas\(/);
    expect(game).toMatch(/CanvasHealthWatchdog/);
    expect(game).toMatch(/recoverGameCanvas/);
  });
});
