import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let lootMod;
let skinsMod;
let stringsMod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-near-miss-'));
  for (const [name, entry] of [
    ['loot', 'src/game/loot.ts'],
    ['skins', 'src/game/skins.ts'],
    ['strings', 'src/game/strings.ts'],
  ]) {
    const outfile = path.join(tempDir, `${name}.mjs`);
    await build({
      entryPoints: [path.resolve(entry)],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2020',
      outfile,
      logLevel: 'silent',
    });
    const mod = await import(pathToFileURL(outfile).href);
    if (name === 'loot') lootMod = mod;
    else if (name === 'skins') skinsMod = mod;
    else stringsMod = mod;
  }
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const ALL_CRATES = ['spaceship', 'animal', 'alien', 'car', 'christmas', 'sports', 'food', 'music', 'fantasy', 'robot'];

test('odds, costs and duplicate refunds are unchanged; the outcome is still rolled first', () => {
  assert.deepEqual({ ...lootMod.LOOT_ODDS }, {
    common: 499000,
    rare: 300000,
    epic: 150000,
    legendary: 50000,
    secret: 1000,
  });
  assert.equal(Object.values(lootMod.LOOT_ODDS).reduce((a, b) => a + b, 0), 1_000_000);
  assert.equal(lootMod.LOOT_COST, 50);
  assert.equal(lootMod.LOOT_TEN_COST, 500);
  assert.deepEqual({ ...lootMod.DUPLICATE_REFUND }, {
    common: 10,
    rare: 25,
    epic: 60,
    legendary: 150,
    secret: 2000,
  });
  // planWheelLanding only lays out an already-decided tier; it never rolls or changes it.
  for (const tier of lootMod.LOOT_TIERS) {
    const before = JSON.stringify({ ...lootMod.LOOT_ODDS });
    lootMod.planWheelLanding(tier, 92, { single: false });
    assert.equal(JSON.stringify({ ...lootMod.LOOT_ODDS }), before);
  }
});

test('forced non-secret outcome lands visually next to the Secret index (all 10 crates, 1x and 10x)', () => {
  for (const crate of ALL_CRATES) {
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crate];
    const secretId = skinsMod.CRATE_SECRET_IDS[crate];
    // Seed 43 is a forced Secret; seed 1 is a non-secret outcome for this catalogue.
    const nonSecret = lootMod.resolveLootOpen({ balance: 100, owned: [], count: 1, seed: 1, catalogue });
    assert.equal(nonSecret.ok, true);
    const result = nonSecret.results[0];
    assert.notEqual(result.tier, 'secret', `${crate} seed 1 is non-secret`);
    assert.notEqual(result.skinId, secretId);

    for (const [single, frameHeight] of [[true, lootMod.WHEEL_NEAR_MISS.singleFrameHeight], [false, lootMod.WHEEL_NEAR_MISS.tenFrameHeight]]) {
      const plan = lootMod.planWheelLanding(result.tier, frameHeight, { single, reducedMotion: false });
      assert.equal(plan.nearMiss, true, `${crate} shows a near miss`);
      assert.equal(plan.winnerCell, lootMod.WHEEL_NEAR_MISS.winnerCell);
      assert.equal(plan.secretCell, plan.winnerCell + 1, `${crate} Secret index is adjacent to the winner index`);
      assert.equal(plan.secretCell, lootMod.WHEEL_NEAR_MISS.secretCell);
      assert.ok(plan.peekPx > 0, 'Secret tile peeks into the frame');
      assert.equal(plan.cellHeight + plan.peekPx, frameHeight);
      assert.equal(plan.offsetPx, -(plan.winnerCell * plan.cellHeight));
      // The secret cell's top edge lands inside the frame, exactly at the winner's bottom edge.
      const secretTop = plan.secretCell * plan.cellHeight + plan.offsetPx;
      const winnerTop = plan.winnerCell * plan.cellHeight + plan.offsetPx;
      assert.equal(winnerTop, 0);
      assert.equal(secretTop, plan.cellHeight);
      assert.ok(secretTop < frameHeight, 'Secret tile is visible beside the result');
      assert.ok(secretTop + plan.peekPx <= frameHeight + 0.001, 'Secret tile peek fits the frame');
      const duration = plan.durationMs;
      assert.ok(duration >= 1200 && duration <= 1600, `calm slow-down ${duration}ms is 1.2-1.6s`);
    }
    const reduced = lootMod.planWheelLanding(result.tier, 92, { single: false, reducedMotion: true });
    assert.equal(reduced.nearMiss, true);
    assert.ok(reduced.durationMs > 0 && reduced.durationMs <= 400, 'Reduce Motion gets a short glide');
  }
});

test('forced Secret outcome still reveals the Secret and never becomes a near miss', () => {
  for (const crate of ALL_CRATES) {
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crate];
    const one = lootMod.resolveLootOpen({ balance: 100, owned: [], count: 1, seed: 43, catalogue });
    assert.equal(one.ok, true);
    assert.equal(one.results[0].tier, 'secret', `${crate} seed 43 is a real Secret`);
    assert.equal(one.results[0].skinId, skinsMod.CRATE_SECRET_IDS[crate]);
    const ten = lootMod.resolveLootOpen({ balance: 1000, owned: [], count: 10, seed: 43, catalogue });
    assert.equal(ten.ok, true);
    assert.equal(ten.results[0].tier, 'secret');
    assert.equal(ten.results.filter((r) => r.tier === 'secret').length, 1);

    for (const [single, frameHeight] of [[true, lootMod.WHEEL_NEAR_MISS.singleFrameHeight], [false, lootMod.WHEEL_NEAR_MISS.tenFrameHeight]]) {
      const plan = lootMod.planWheelLanding('secret', frameHeight, { single, reducedMotion: false });
      assert.equal(plan.nearMiss, false, 'a real Secret is not a near miss');
      assert.equal(plan.secretCell, null, 'no extra Secret tile beside a real Secret');
      assert.equal(plan.peekPx, 0);
      assert.equal(plan.cellHeight, frameHeight);
      assert.equal(plan.offsetPx, -(plan.winnerCell * frameHeight), 'the Secret winner fills the frame as today');
    }
    // In OPEN 10 the non-secret results in the same batch still show a near miss before the last reveal.
    const nearMisses = ten.results.map((r, index) => ({ index, tier: r.tier })).filter((r) => r.tier !== 'secret' && r.index < ten.results.length - 1);
    assert.ok(nearMisses.length >= 1, `${crate} OPEN 10 has a near miss before the last reveal`);
  }
  const { STRINGS } = stringsMod;
  assert.equal(STRINGS.en['loot.nearMiss'], 'So close!');
  assert.equal(STRINGS.zh['loot.nearMiss'], '就差一点！');
  assert.equal(stringsMod.t('loot.nearMiss', 'en'), 'So close!');
  assert.equal(stringsMod.t('loot.nearMiss', 'zh'), '就差一点！');
});
