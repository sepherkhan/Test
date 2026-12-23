import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let levels;
let config;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-pass-a-'));
  const outLevels = path.join(tempDir, 'levels.mjs');
  const outConfig = path.join(tempDir, 'config.mjs');
  await build({
    entryPoints: [path.resolve('src/game/levels.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile: outLevels,
    logLevel: 'silent',
  });
  await build({
    entryPoints: [path.resolve('src/game/config.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile: outConfig,
    logLevel: 'silent',
  });
  levels = await import(pathToFileURL(outLevels).href);
  config = await import(pathToFileURL(outConfig).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

test('3-star goals match the samples and stay below a perfect run', () => {
  const samples = [
    [1, 31, 3880, 2859],
    [10, 40, 6197, 4566],
    [20, 50, 8964, 6605],
    [30, 60, 12753, 9397],
  ];
  for (const [L, T, gold, silver] of samples) {
    assert.equal(levels.targetFor(L), T, `T(${L})`);
    assert.equal(levels.goldFor(L), gold, `gold(${L})`);
    assert.equal(levels.silverFor(L), silver, `silver(${L})`);
  }
  for (let L = 1; L <= levels.MAX_LEVEL; L++) {
    const P = levels.perfectRunFor(L);
    const gold = levels.goldFor(L);
    assert.equal(levels.goldStarsInPerfectRun(L), Math.floor(levels.targetFor(L) / 4));
    assert.equal(levels.perfectRunFor(L), 100 * levels.targetFor(L) + levels.goldStarsInPerfectRun(L) * levels.goldValueFor(L));
    assert.ok(gold < P, `L${L}: gold ${gold} must be below P ${P}`);
    assert.ok(gold > 0.7 * P, `L${L}: gold ${gold} must be above 0.70*P ${0.7 * P}`);
    assert.equal(levels.silverFor(L), Math.round(gold * levels.STAR_TWO_RATIO), `L${L}: old silver ratio`);
    assert.equal(levels.starsForScore(L, gold - 1), 2);
    assert.equal(levels.starsForScore(L, gold), 3);
    assert.equal(levels.starsForScore(L, levels.silverFor(L) - 1), 1);
    assert.equal(levels.starsForScore(L, levels.silverFor(L)), 2);
  }
});

test('3-star share rises linearly from 0.80 at L1 to 0.88 at L60', () => {
  assert.ok(Math.abs(levels.starShareFor(1) - 0.8) < 1e-9);
  assert.ok(Math.abs(levels.starShareFor(60) - 0.88) < 1e-9);
  assert.ok(Math.abs(levels.starShareFor(30) - (0.8 + (0.08 * 29) / 59)) < 1e-9);
  assert.ok(Math.abs(levels.starShareFor(0) - 0.8) < 1e-9);
  // Late levels 61-100 use the fixed 0.87 star-3 share.
  for (let L = 61; L <= levels.MAX_LEVEL; L++) assert.ok(Math.abs(levels.starShareFor(L) - 0.87) < 1e-9);
  for (let L = 2; L <= 60; L++) assert.ok(levels.starShareFor(L) > levels.starShareFor(L - 1));
});

test('blackout and gravity well are gone from every level and schedule', () => {
  const banned = ['BL', 'GW'];
  for (const level of levels.LEVELS_TABLE) {
    for (const code of banned) {
      assert.ok(!level.allowed.includes(code), `L${level.id} allowed has ${code}`);
      assert.ok(!level.patterns.includes(code), `L${level.id} patterns has ${code}`);
      assert.ok(!level.mechanics.includes(code), `L${level.id} mechanics has ${code}`);
    }
    assert.ok(!/LIGHTS OUT|GRAVITY/i.test(level.name + ' ' + level.twist + ' ' + level.tip), `L${level.id} copy mentions removed mechanic`);
  }
  assert.equal(levels.getLevel(16).name, 'CROSS STEP');
  assert.equal(levels.getLevel(16).target, 46);
  assert.equal(levels.getLevel(18).name, 'SPLIT LANE');
  assert.equal(levels.getLevel(18).target, 48);
  const allNames = Object.values(levels.COPY).flat().join(' ');
  assert.ok(!/LIGHTS OUT|GRAVITY/i.test(JSON.stringify(levels.COPY)));
  assert.ok(allNames.length > 0);
});

test('level time T(L) = 30 + L and speed/interval tables extend cleanly', () => {
  for (let L = 1; L <= 30; L++) {
    const d = levels.getLevel(L);
    assert.equal(d.target, 30 + L);
    assert.equal(d.speed, Math.round(((320 * Math.pow(1.04, L - 1)) / 5)) * 5);
    assert.ok(d.interval >= 0.46);
    assert.equal(d.difficulty, Math.pow(1.045, L - 1));
  }
  assert.ok(levels.speedFormulaFor(31) > levels.speedFormulaFor(30));
  assert.ok(levels.targetFor(31) > levels.targetFor(30));
  for (const key of Object.keys(levels.GAUNTLETS)) {
    assert.ok(levels.GAUNTLETS[key].entries.every((e) => e.code !== 'BL' && e.code !== 'GW'));
  }
});

test('power-up pickup radius is at least 40% larger and covers the glow', () => {
  const { POWER, PLAYER } = config;
  assert.equal(POWER.radius, 24);
  assert.equal(POWER.haloScale, 2.1);
  assert.equal(POWER.reach, Math.round(PLAYER.radius + POWER.radius * POWER.haloScale));
  assert.equal(POWER.reach, 74);
  assert.ok(POWER.reach >= 38 * 1.4, `reach ${POWER.reach} must be at least 1.4x old 38`);
});

test('power-up weights sum to 100 with AEGIS kept and FREEZE removed', () => {
  const { POWER } = config;
  const weights = POWER.weights;
  assert.equal(Object.values(weights).reduce((a, b) => a + b, 0), 100);
  assert.ok(weights.aegis > 0);
  assert.equal(POWER.aegisCharges, 1);
  assert.equal(Object.keys(weights).length, 6);
  assert.equal('freeze' in weights, false);
  assert.equal('freezeDuration' in POWER, false);
});
