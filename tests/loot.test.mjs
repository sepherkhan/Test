import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let mod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-loot-'));
  const outfile = path.join(tempDir, 'loot.mjs');
  await build({
    entryPoints: [path.resolve('src/game/loot.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile,
    logLevel: 'silent',
  });
  mod = await import(pathToFileURL(outfile).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const catalogue = [
  { id: 'c1', tier: 'common' },
  { id: 'r1', tier: 'rare' },
  { id: 'e1', tier: 'epic' },
  { id: 'l1', tier: 'legendary' },
  { id: 's1', tier: 'secret' },
];

test('PASS D odds are whole numbers out of 1,000,000 that sum exactly', () => {
  assert.deepEqual(mod.LOOT_ODDS, {
    common: 499000,
    rare: 300000,
    epic: 150000,
    legendary: 50000,
    secret: 1000,
  });
  const sum = Object.values(mod.LOOT_ODDS).reduce((a, b) => a + b, 0);
  assert.equal(sum, 1_000_000);
  assert.equal(mod.LOOT_ODDS_TOTAL, 1_000_000);
  assert.deepEqual(mod.LOOT_TIERS, ['common', 'rare', 'epic', 'legendary', 'secret']);
  assert.equal(mod.LOOT_COST, 50);
  assert.equal(mod.LOOT_TEN_COST, 500);
  assert.equal('premium' in mod, false);
  assert.equal('PREMIUM_ODDS' in mod, false);
});

test('100,000-open simulation lands within 0.8 percentage points of the odds', () => {
  const { total, counts } = mod.simulateLoot(123456, 100_000, catalogue);
  assert.equal(total, 100_000);
  const expected = { common: 49.9, rare: 30, epic: 15, legendary: 5, secret: 0.1 };
  for (const tier of mod.LOOT_TIERS) {
    const pct = (counts[tier] / total) * 100;
    assert.ok(
      Math.abs(pct - expected[tier]) <= 0.8,
      `${tier}: ${pct.toFixed(3)}% is not within 0.8pp of ${expected[tier]}%`,
    );
  }
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), total);
});

test('same seed is deterministic and the tier is decided before the reveal', () => {
  const a = mod.resolveLootOpen({ balance: 500, owned: [], count: 10, seed: 98765, catalogue });
  const b = mod.resolveLootOpen({ balance: 500, owned: [], count: 10, seed: 98765, catalogue });
  assert.deepEqual(a, b);
  assert.equal(a.ok, true);
  assert.equal(a.results.length, 10);
  const firstTier = mod.rollLootTier(mod.createLootRng(98765));
  assert.equal(a.results[0].tier, firstTier);
  assert.ok(a.results.every((r) => mod.LOOT_TIERS.includes(r.tier)));
});

test('1x costs 50, 10x costs 500 and insufficient balance changes nothing', () => {
  const failTen = mod.resolveLootOpen({ balance: 499, owned: ['c1'], count: 10, seed: 1, catalogue });
  assert.deepEqual(failTen, { ok: false, reason: 'insufficient' });
  const failOne = mod.resolveLootOpen({ balance: 49, owned: [], count: 1, seed: 1, catalogue });
  assert.deepEqual(failOne, { ok: false, reason: 'insufficient' });

  const one = mod.resolveLootOpen({ balance: 50, owned: [], count: 1, seed: 1, catalogue });
  assert.equal(one.ok, true);
  assert.equal(one.spent, 50);
  assert.equal(one.results.length, 1);

  const ten = mod.resolveLootOpen({ balance: 500, owned: [], count: 10, seed: 1, catalogue });
  assert.equal(ten.ok, true);
  assert.equal(ten.spent, 500);
  assert.equal(ten.balanceAfter, ten.refund);
  assert.equal(ten.results.length, 10);
});

function findAllCommonSeed() {
  for (let seed = 1; seed < 100_000; seed++) {
    const rng = mod.createLootRng(seed);
    let all = true;
    for (let i = 0; i < 10; i++) {
      if (mod.rollLootTier(rng) !== 'common') {
        all = false;
        break;
      }
      mod.pickLootSkin('common', rng, [{ id: 'c1', tier: 'common' }]);
    }
    if (all) return seed;
  }
  throw new Error('no all-common seed found');
}

test('duplicates refund by tier and a duplicate inside a 10x batch refunds in order', () => {
  const allCommonSeed = findAllCommonSeed();
  const one = mod.resolveLootOpen({
    balance: 100,
    owned: ['c1'],
    count: 1,
    seed: allCommonSeed,
    catalogue: [{ id: 'c1', tier: 'common' }],
  });
  assert.equal(one.ok, true);
  assert.equal(one.spent, 50);
  assert.equal(one.refund, 10);
  assert.equal(one.balanceAfter, 60);
  assert.deepEqual(one.results, [{ skinId: 'c1', tier: 'common', duplicate: true, refund: 10 }]);
  assert.deepEqual(one.ownedAfter, ['c1']);

  const ten = mod.resolveLootOpen({
    balance: 1000,
    owned: ['c1'],
    count: 10,
    seed: allCommonSeed,
    catalogue: [{ id: 'c1', tier: 'common' }],
  });
  assert.equal(ten.ok, true);
  assert.equal(ten.spent, 500);
  assert.equal(ten.refund, 100);
  assert.equal(ten.balanceAfter, 600);
  assert.equal(ten.results.filter((r) => r.duplicate).length, 10);
  assert.deepEqual(ten.ownedAfter, ['c1']);
});

test('a duplicate secret pays the big 2,000 SPARK refund', () => {
  let secretSeed = null;
  for (let seed = 1; seed < 100_000; seed++) {
    if (mod.rollLootTier(mod.createLootRng(seed)) === 'secret') {
      secretSeed = seed;
      break;
    }
  }
  assert.ok(secretSeed !== null, 'found a secret seed');
  const result = mod.resolveLootOpen({
    balance: 50,
    owned: ['s1'],
    count: 1,
    seed: secretSeed,
    catalogue: [{ id: 's1', tier: 'secret' }],
  });
  assert.equal(result.ok, true);
  assert.equal(result.spent, 50);
  assert.equal(result.refund, 2000);
  assert.equal(result.balanceAfter, 2000);
  assert.deepEqual(result.results, [{ skinId: 's1', tier: 'secret', duplicate: true, refund: 2000 }]);
});

test('refund table covers the five crate tiers', () => {
  assert.deepEqual(mod.DUPLICATE_REFUND, {
    common: 10,
    rare: 25,
    epic: 60,
    legendary: 150,
    secret: 2000,
  });
  assert.equal('uncommon' in mod.DUPLICATE_REFUND, false);
  assert.equal('mythic' in mod.DUPLICATE_REFUND, false);
});

test('tier roller follows the cumulative weights at boundaries', () => {
  assert.equal(mod.rollLootTier(() => 0), 'common');
  assert.equal(mod.rollLootTier(() => 0.498999), 'common');
  assert.equal(mod.rollLootTier(() => 0.499), 'rare');
  assert.equal(mod.rollLootTier(() => 0.798999), 'rare');
  assert.equal(mod.rollLootTier(() => 0.799), 'epic');
  assert.equal(mod.rollLootTier(() => 0.948999), 'epic');
  assert.equal(mod.rollLootTier(() => 0.949), 'legendary');
  assert.equal(mod.rollLootTier(() => 0.998999), 'legendary');
  assert.equal(mod.rollLootTier(() => 0.999), 'secret');
  assert.equal(mod.rollLootTier(() => 0.999999), 'secret');
});
