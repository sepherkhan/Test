import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GLOW_PALETTE, GlowSpriteCache, glowBucketFor, glowCache, isRedHue } from '../src/game/glowCache';
import { drawShieldArt, getSkin } from '../src/game/skins';
import { drawCharacterArt } from '../src/game/characters';

function fakeCanvasContext(): CanvasRenderingContext2D {
  const gradient = () => ({ addColorStop: () => {} });
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    lineCap: 'round',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    rect: () => {},
    fill: () => {},
    stroke: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clip: () => {},
    drawImage: () => {},
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    setLineDash: () => {},
    setTransform: () => {},
    resetTransform: () => {},
    measureText: () => ({ width: 10 }),
  } as unknown as CanvasRenderingContext2D;
}

function countingContext() {
  const counts = { radial: 0, linear: 0, drawImage: 0 };
  const gradient = () => ({ addColorStop: () => {} });
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get(t, prop) {
      if (prop === 'createRadialGradient') {
        return () => {
          counts.radial++;
          return gradient();
        };
      }
      if (prop === 'createLinearGradient') {
        return () => {
          counts.linear++;
          return gradient();
        };
      }
      if (prop === 'drawImage') {
        return () => {
          counts.drawImage++;
        };
      }
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop === 'getLineDash') return () => [];
      if (prop === 'createPattern') return () => null;
      if (prop in t) return t[prop as string];
      return () => {};
    },
    set(t, prop, value) {
      t[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, counts };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('glow performance pass', () => {
  it('palette has no red hues', () => {
    for (const [name, rgb] of Object.entries(GLOW_PALETTE)) {
      expect(isRedHue(rgb), `${name} (${rgb})`).toBe(false);
    }
    expect(isRedHue('255,45,85')).toBe(true);
    expect(isRedHue('#ff0000')).toBe(true);
  });

  it('glow helper returns cached sprites and caps entries, colours and buckets', () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeCanvasContext());
    const cache = new GlowSpriteCache({ maxEntries: 4, maxColors: 2, maxBuckets: 2 });
    let draws = 0;
    const a = cache.get('aura:cyan', 'cyan', 64, () => {
      draws++;
    });
    const b = cache.get('aura:cyan', 'cyan', 64, () => {
      draws++;
    });
    expect(a).toBe(b);
    expect(draws).toBe(1);
    expect(cache.size).toBe(1);

    for (let i = 0; i < 24; i++) {
      cache.get(`k${i}`, `color-${i % 6}`, [32, 64, 128, 256][i % 4], () => {});
    }
    expect(cache.size).toBeLessThanOrEqual(4);
    expect(cache.colorCount).toBeLessThanOrEqual(2);
    expect(cache.bucketCount).toBeLessThanOrEqual(2);
    spy.mockRestore();
  });

  it('shared glow cache is bounded and returns the same sprite for the same key', () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeCanvasContext());
    const a = glowCache.get('test:shared', 'cyan', 64, () => {});
    const b = glowCache.get('test:shared', 'cyan', 64, () => {});
    expect(a).toBe(b);
    expect(glowCache.size).toBeLessThanOrEqual(glowCache.maxEntries);
    expect(glowCache.colorCount).toBeLessThanOrEqual(glowCache.maxColors);
    expect(glowCache.bucketCount).toBeLessThanOrEqual(glowCache.maxBuckets);
    spy.mockRestore();
  });

  it('glow bucket helper picks a bounded size bucket', () => {
    expect(glowBucketFor(8)).toBe(32);
    expect(glowBucketFor(40)).toBe(128);
    expect(glowBucketFor(500)).toBe(256);
  });

  it('hot render sources have no shadowBlur and no getImageData', () => {
    for (const file of ['src/game/renderer.ts', 'src/game/skins.ts', 'src/game/characters.ts']) {
      const source = readFileSync(path.resolve(file), 'utf8');
      expect(source, file).not.toMatch(/\bshadowBlur\b/);
      expect(source, file).not.toMatch(/\bgetImageData\b/);
    }
  });

  it('hot render paths do not create gradients on the frame context', () => {
    const renderer = readFileSync(path.resolve('src/game/renderer.ts'), 'utf8');
    for (const method of ['drawBoss5', 'drawWalls', 'drawZones']) {
      const start = renderer.indexOf(`private ${method}(`);
      expect(start, method).toBeGreaterThanOrEqual(0);
      const end = renderer.indexOf('\n  private ', start + 10);
      const body = renderer.slice(start, end > 0 ? end : undefined);
      expect(body, method).not.toMatch(/\bctx\.create(?:Linear|Radial)Gradient/);
    }
    expect(renderer).toMatch(/glowCache\.get\(/);
    const skins = readFileSync(path.resolve('src/game/skins.ts'), 'utf8');
    expect(skins).not.toMatch(/\bctx\.create(?:Linear|Radial)Gradient/);
    expect(skins).toMatch(/glowCache\.get\(/);
    const characters = readFileSync(path.resolve('src/game/characters.ts'), 'utf8');
    expect(characters).not.toMatch(/\bctx\.create(?:Linear|Radial)Gradient/);
    expect(characters).not.toMatch(/\bcreate(?:Linear|Radial)Gradient\s*\(/);
    expect(characters).not.toMatch(/\bdrawImage\s*\(/);
  });

  it('shield and character draws use cached sprites instead of per-frame gradients', () => {
    const shield = countingContext();
    const shieldSkin = getSkin('ship-starhopper');
    drawShieldArt(shield.ctx, shieldSkin, 5, 1.2, 30, false);
    drawShieldArt(shield.ctx, shieldSkin, 5, 1.3, 30, false);
    expect(shield.counts.radial).toBe(0);
    expect(shield.counts.linear).toBe(0);
    expect(shield.counts.drawImage).toBeGreaterThan(0);

    for (const id of ['ship-starhopper', 'ship-lunar-scout', 'ship-void-star', 'car-phantom-racer']) {
      const skin = getSkin(id);
      const art = countingContext();
      drawCharacterArt(art.ctx, skin.character, 1.2, 30);
      drawCharacterArt(art.ctx, skin.character, 1.3, 30);
      expect(art.counts.radial, id).toBe(0);
      expect(art.counts.linear, id).toBe(0);
      expect(art.counts.drawImage, id).toBe(0);
    }
  });
});
