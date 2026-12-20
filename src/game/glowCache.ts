/**
 * Bounded cache of pre-rendered glow sprites.
 *
 * Older iPads pay a large cost for per-frame blur filters and gradient creation.
 * This module builds each glow once into a small offscreen canvas and lets the
 * renderer draw it with `drawImage`. Entries are capped by total count, colour
 * count and size-bucket count so memory cannot grow without bound. Evicted or
 * cleared canvases have width and height set to 0 before release (WebKit 195325).
 */

import { releaseCanvas } from './canvasRecovery';

/** Size buckets (px) used for cached glow canvases. */
export const GLOW_BUCKETS = [32, 64, 128, 256] as const;

/** Existing neon palette used by the glow sprites. No red hues. */
export const GLOW_PALETTE = {
  cyan: '0,229,255',
  pink: '255,62,165',
  violet: '178,107,255',
  amber: '255,170,40',
  gold: '255,190,60',
  green: '56,224,123',
  white: '255,255,255',
} as const;

export interface GlowSpriteCacheOptions {
  maxEntries?: number;
  maxColors?: number;
  maxBuckets?: number;
}

/** Pick the smallest glow bucket that fits a diameter. */
export function glowBucketFor(radius: number): number {
  const diameter = Math.max(1, radius * 2);
  for (const bucket of GLOW_BUCKETS) {
    if (diameter <= bucket) return bucket;
  }
  return GLOW_BUCKETS[GLOW_BUCKETS.length - 1];
}

function parseRgb(color: string): [number, number, number] | null {
  const raw = color.trim();
  if (raw.startsWith('#')) {
    const hex = raw.slice(1);
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    const n = Number.parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const parts = raw.split(',').map((part) => Number(part.trim()));
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return [parts[0], parts[1], parts[2]];
}

/**
 * True when a colour sits in the red hue band (roughly 340°..20°).
 * Magenta/pink, amber, green, cyan and violet are not red.
 */
export function isRedHue(color: string): boolean {
  const rgb = parseRgb(color);
  if (!rgb) return false;
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta < 0.08) return false;
  const light = (max + min) / 2;
  const sat = delta / (1 - Math.abs(2 * light - 1));
  if (sat < 0.35) return false;
  let hue: number;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  return hue <= 20 || hue >= 340;
}

function makeCanvas(size: number): HTMLCanvasElement {
  if (typeof document === 'undefined') {
    // Node-side tests use mock contexts; keep the cache usable without a DOM.
    return { width: size, height: size } as HTMLCanvasElement;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

export class GlowSpriteCache {
  readonly maxEntries: number;
  readonly maxColors: number;
  readonly maxBuckets: number;

  private readonly entries = new Map<string, HTMLCanvasElement>();
  private readonly colors = new Map<string, Set<string>>();
  private readonly buckets = new Map<number, Set<string>>();

  constructor(options: GlowSpriteCacheOptions = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? 64);
    this.maxColors = Math.max(1, options.maxColors ?? 24);
    this.maxBuckets = Math.max(1, options.maxBuckets ?? GLOW_BUCKETS.length);
  }

  get size(): number {
    return this.entries.size;
  }

  get colorCount(): number {
    return this.colors.size;
  }

  get bucketCount(): number {
    return this.buckets.size;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  /**
   * Return the cached sprite for `key`, building it once with `draw`.
   * `colorKey` and `bucket` drive the colour and size-bucket caps.
   */
  get(
    key: string,
    colorKey: string,
    bucket: number,
    draw: (c: CanvasRenderingContext2D, size: number) => void,
  ): HTMLCanvasElement {
    const existing = this.entries.get(key);
    if (existing && existing.width > 0 && existing.height > 0) return existing;
    if (existing) this.deleteKey(key);

    if (!this.colors.has(colorKey) && this.colors.size >= this.maxColors) {
      const oldestColor = this.colors.keys().next().value;
      if (oldestColor !== undefined) this.evictColor(oldestColor);
    }
    if (!this.buckets.has(bucket) && this.buckets.size >= this.maxBuckets) {
      const oldestBucket = this.buckets.keys().next().value;
      if (oldestBucket !== undefined) this.evictBucket(oldestBucket);
    }
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.deleteKey(oldest);
    }

    const canvas = makeCanvas(bucket);
    if (typeof document !== 'undefined') {
      let c: CanvasRenderingContext2D | null = null;
      try {
        c = canvas.getContext('2d');
      } catch {
        c = null;
      }
      if (!c) {
        // Do not cache a canvas whose backing store could not be created.
        releaseCanvas(canvas);
        return canvas;
      }
      draw(c, bucket);
    }
    this.entries.set(key, canvas);
    let colorKeys = this.colors.get(colorKey);
    if (!colorKeys) {
      colorKeys = new Set();
      this.colors.set(colorKey, colorKeys);
    }
    colorKeys.add(key);
    let bucketKeys = this.buckets.get(bucket);
    if (!bucketKeys) {
      bucketKeys = new Set();
      this.buckets.set(bucket, bucketKeys);
    }
    bucketKeys.add(key);
    return canvas;
  }

  clear(): void {
    for (const canvas of this.entries.values()) releaseCanvas(canvas);
    this.entries.clear();
    this.colors.clear();
    this.buckets.clear();
  }

  private deleteKey(key: string): void {
    const canvas = this.entries.get(key);
    this.entries.delete(key);
    releaseCanvas(canvas);
    for (const [colorKey, keys] of this.colors) {
      if (!keys.delete(key)) continue;
      if (keys.size === 0) this.colors.delete(colorKey);
    }
    for (const [bucket, keys] of this.buckets) {
      if (!keys.delete(key)) continue;
      if (keys.size === 0) this.buckets.delete(bucket);
    }
  }

  private evictColor(colorKey: string): void {
    const keys = this.colors.get(colorKey);
    if (!keys) return;
    for (const key of [...keys]) this.deleteKey(key);
  }

  private evictBucket(bucket: number): void {
    const keys = this.buckets.get(bucket);
    if (!keys) return;
    for (const key of [...keys]) this.deleteKey(key);
  }
}

/** Shared glow sprite cache used by the renderer, skins and character art. */
export const glowCache = new GlowSpriteCache();
