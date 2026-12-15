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
  { id: 'u1', tier: 'uncommon' },
  { id: 'r1', tier: 'rare' },
  { id: 'e1', tier: 'epic' },
  { id: 'red1', tier: 'red' },
  { id: 'm1', tier: 'mythic' },
];

test('odds are whole numbers out of 1,000,000 and sum exactly', () => {
  assert.deepEqual(mod.LOOT_ODDS, {
    common: 550000,
    uncommon: 250000,
    rare: 144900,
    epic: 50000,
    red: 5000,
    mythic: 100,
  });
  const sum = Object.values(mod.LOOT_ODDS).reduce((a, b) => a + b, 0);
  assert.equal(sum, 1_000_000);
  assert.equal(mod.LOOT_ODDS_TOTAL, 1_000_000);
  assert.deepEqual(mod.LOOT_TIERS, ['common', 'uncommon', 'rare', 'epic', 'red', 'mythic']);
  assert.equal(mod.LOOT_COST, 50);
  assert.equal(mod.LOOT_TEN_COST, 500);
});

test('100,000-open simulation lands within 0.8 percentage points', () => {
  const { total, counts } = mod.simulateLoot(123456, 100_000, catalogue);
  assert.equal(total, 100_000);
  const expected = {
    common: 55,
    uncommon: 25,
    rare: 14.49,
    epic: 5,
    red: 0.5,
    mythic: 0.01,
  };
  for (const tier of mod.LOOT_TIERS) {
    const pct = (counts[tier] / total) * 100;
    assert.ok(
      Math.abs(pct - expected[tier]) <= 0.8,
      `${tier}: ${pct.toFixed(3)}% is not within 0.8pp of ${expected[tier]}%`,
    );
  }
  assert.equal(
    Object.values(counts).reduce((a, b) => a + b, 0),
    total,
  );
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

test('10x costs 500 and insufficient balance changes nothing', () => {
  const fail = mod.resolveLootOpen({ balance: 499, owned: ['c1'], count: 10, seed: 1, catalogue });
  assert.deepEqual(fail, { ok: false, reason: 'insufficient' });
  const one = mod.resolveLootOpen({ balance: 49, owned: [], count: 1, seed: 1, catalogue });
  assert.deepEqual(one, { ok: false, reason: 'insufficient' });

  const ok = mod.resolveLootOpen({ balance: 500, owned: [], count: 10, seed: 1, catalogue });
  assert.equal(ok.ok, true);
  assert.equal(ok.spent, 500);
  assert.equal(ok.balanceAfter, ok.refund);
  assert.equal(ok.results.length, 10);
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
      // The resolver also consumes one draw to pick the skin.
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

test('new skins are added once, then later copies in the same batch refund', () => {
  const allCommonSeed = findAllCommonSeed();
  const result = mod.resolveLootOpen({
    balance: 1000,
    owned: [],
    count: 10,
    seed: allCommonSeed,
    catalogue: [{ id: 'c1', tier: 'common' }],
  });
  assert.equal(result.ok, true);
  assert.equal(result.results[0].duplicate, false);
  assert.equal(result.results[0].refund, 0);
  assert.equal(result.results[1].duplicate, true);
  assert.equal(result.results[1].refund, 10);
  assert.deepEqual(result.ownedAfter, ['c1']);
  assert.equal(result.refund, 90);
  assert.equal(result.balanceAfter, 590);
});

test('refund table matches the six tiers', () => {
  assert.deepEqual(mod.DUPLICATE_REFUND, {
    common: 10,
    uncommon: 25,
    rare: 60,
    epic: 150,
    red: 600,
    mythic: 2000,
  });
  assert.equal(mod.DUPLICATE_REFUND.red, 600);
  assert.equal(mod.DUPLICATE_REFUND.mythic, 2000);
});

test('tier roller follows the cumulative weights at boundaries', () => {
  assert.equal(mod.rollLootTier(() => 0), 'common');
  assert.equal(mod.rollLootTier(() => 0.549999), 'common');
  assert.equal(mod.rollLootTier(() => 0.55), 'uncommon');
  assert.equal(mod.rollLootTier(() => 0.799999), 'uncommon');
  assert.equal(mod.rollLootTier(() => 0.8), 'rare');
  assert.equal(mod.rollLootTier(() => 0.944899), 'rare');
  assert.equal(mod.rollLootTier(() => 0.9449), 'epic');
  assert.equal(mod.rollLootTier(() => 0.994899), 'epic');
  assert.equal(mod.rollLootTier(() => 0.9949), 'red');
  assert.equal(mod.rollLootTier(() => 0.999899), 'red');
  assert.equal(mod.rollLootTier(() => 0.9999), 'mythic');
  assert.equal(mod.rollLootTier(() => 0.999999), 'mythic');
});
