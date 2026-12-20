import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let glowMod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-glow-perf-'));
  const outfile = path.join(tempDir, 'glowCache.mjs');
  await build({
    entryPoints: [path.resolve('src/game/glowCache.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile,
    logLevel: 'silent',
  });
  glowMod = await import(pathToFileURL(outfile).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function fakeCanvas() {
  const gradient = () => ({ addColorStop: () => {} });
  const ctx = {
    fillStyle: '',
    fillRect: () => {},
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    ellipse: () => {},
    clip: () => {},
    createLinearGradient: gradient,
    createRadialGradient: gradient,
  };
  return { width: 0, height: 0, getContext: () => ctx };
}

test('glow palette has no red hues', () => {
  for (const [name, rgb] of Object.entries(glowMod.GLOW_PALETTE)) {
    assert.equal(glowMod.isRedHue(rgb), false, `${name} (${rgb}) is not a red hue`);
  }
  assert.equal(glowMod.isRedHue('255,45,85'), true, 'pure red hazard colour is detected');
  assert.equal(glowMod.isRedHue('#ff0000'), true, 'hex red is detected');
});

test('glow helper returns cached sprites and the cache stays bounded', () => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => fakeCanvas() };
  try {
    const cache = new glowMod.GlowSpriteCache({ maxEntries: 4, maxColors: 2, maxBuckets: 2 });
    let draws = 0;
    const first = cache.get('aura:cyan', 'cyan', 64, () => {
      draws++;
    });
    const second = cache.get('aura:cyan', 'cyan', 64, () => {
      draws++;
    });
    assert.equal(first, second, 'same key returns the same cached canvas');
    assert.equal(draws, 1, 'draw callback runs only on cache miss');
    assert.equal(cache.size, 1);

    for (let i = 0; i < 24; i++) {
      cache.get(`k${i}`, `color-${i % 6}`, [32, 64, 128, 256][i % 4], () => {});
    }
    assert.ok(cache.size <= 4, `entries ${cache.size} <= 4`);
    assert.ok(cache.colorCount <= 2, `colours ${cache.colorCount} <= 2`);
    assert.ok(cache.bucketCount <= 2, `buckets ${cache.bucketCount} <= 2`);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('glow cache zeroes evicted and cleared canvases, then rebuilds on demand', () => {
  const previousDocument = globalThis.document;
  const created = [];
  globalThis.document = {
    createElement: () => {
      const canvas = fakeCanvas();
      created.push(canvas);
      return canvas;
    },
  };
  try {
    const cache = new glowMod.GlowSpriteCache({ maxEntries: 2, maxColors: 4, maxBuckets: 4 });
    let draws = 0;
    const countDraw = () => {
      draws++;
    };
    const a = cache.get('a', 'cyan', 64, countDraw);
    const b = cache.get('b', 'cyan', 64, countDraw);
    cache.get('c', 'cyan', 64, countDraw);
    assert.equal(cache.size, 2);
    assert.equal(a.width, 0, 'evicted sprite width is zeroed');
    assert.equal(a.height, 0, 'evicted sprite height is zeroed');
    assert.ok(b.width > 0, 'remaining sprite still has a backing store');
    assert.equal(draws, 3, 'each miss drew once');

    const rebuilt = cache.get('a', 'cyan', 64, countDraw);
    assert.notEqual(rebuilt, a, 'rebuild creates a new canvas');
    assert.ok(rebuilt.width > 0 && rebuilt.height > 0, 'rebuilt sprite has a backing store');
    assert.equal(draws, 4, 'rebuild ran the draw callback again');

    const live = created.filter((canvas) => canvas.width > 0 || canvas.height > 0);
    assert.equal(live.length, cache.size);
    cache.clear();
    assert.equal(cache.size, 0, 'clear drops every entry');
    for (const canvas of live) {
      assert.equal(canvas.width, 0, 'cleared sprite width is zeroed');
      assert.equal(canvas.height, 0, 'cleared sprite height is zeroed');
    }

    const nullContextCache = new glowMod.GlowSpriteCache({ maxEntries: 2, maxColors: 2, maxBuckets: 2 });
    globalThis.document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    };
    const blank = nullContextCache.get('null', 'cyan', 64, countDraw);
    assert.equal(blank.width, 0, 'failed backing store is released');
    assert.equal(nullContextCache.size, 0, 'failed backing store is not cached');
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('glow bucket helper picks a bounded size bucket', () => {
  assert.equal(glowMod.glowBucketFor(8), 32);
  assert.equal(glowMod.glowBucketFor(40), 128);
  assert.equal(glowMod.glowBucketFor(500), 256);
});

test('hot render sources have no shadowBlur and no getImageData', async () => {
  for (const file of ['src/game/renderer.ts', 'src/game/skins.ts', 'src/game/characters.ts']) {
    const source = await readFile(file, 'utf8');
    assert.equal(/\bshadowBlur\b/.test(source), false, `${file} has no shadowBlur`);
    assert.equal(/\bgetImageData\b/.test(source), false, `${file} has no getImageData`);
  }
});

test('hot render paths do not create gradients on the frame context', async () => {
  const renderer = await readFile('src/game/renderer.ts', 'utf8');
  for (const method of ['drawBoss5', 'drawWalls', 'drawZones']) {
    const start = renderer.indexOf(`private ${method}(`);
    assert.ok(start >= 0, `${method} exists`);
    const end = renderer.indexOf('\n  private ', start + 10);
    const body = renderer.slice(start, end > 0 ? end : undefined);
    assert.equal(/\bctx\.create(?:Linear|Radial)Gradient/.test(body), false, `${method} creates no frame gradient`);
  }
  assert.match(renderer, /glowCache\.get\(/, 'renderer uses the bounded glow cache');

  const skins = await readFile('src/game/skins.ts', 'utf8');
  assert.equal(/\bctx\.create(?:Linear|Radial)Gradient/.test(skins), false, 'skins.ts creates no frame gradient');
  assert.match(skins, /glowCache\.get\(/, 'skins.ts uses the bounded glow cache');
  const characters = await readFile('src/game/characters.ts', 'utf8');
  assert.equal(/\bctx\.create(?:Linear|Radial)Gradient/.test(characters), false, 'characters.ts creates no frame gradient');
  assert.equal(/\bdrawImage\s*\(/.test(characters), false, 'characters.ts uses stacked translucent fills instead of images');
  assert.equal(/\bcreate(?:Linear|Radial)Gradient\s*\(/.test(characters), false, 'characters.ts has no gradient creation at all');
});
