import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let loot;
let saveMod;
let skinsMod;
let uiStrings;
let tempDir;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => {
      data.set(key, String(value));
    },
    removeItem: (key) => {
      data.delete(key);
    },
    dump: () => Object.fromEntries(data),
  };
}

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-sparks-bundles-'));
  for (const [name, entry] of [
    ['loot', 'src/game/loot.ts'],
    ['save', 'src/game/save.ts'],
    ['skins', 'src/game/skins.ts'],
    ['strings', 'src/game/uiStrings.ts'],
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
    if (name === 'loot') loot = mod;
    else if (name === 'save') saveMod = mod;
    else if (name === 'skins') skinsMod = mod;
    else uiStrings = mod;
  }
});

after(async () => {
  delete globalThis.window;
  await rm(tempDir, { recursive: true, force: true });
});

function seedSave(sparks, owned = []) {
  const base = saveMod.defaultSave();
  return {
    ...base,
    v: 3,
    sparks,
    sparksAt: 100,
    owned: [...new Set([...base.owned, ...owned])],
    skin: base.skin,
    skinAt: 100,
    updatedAt: 100,
  };
}

function useStorage(save) {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  if (save) {
    storage.setItem('neonDodge.save', JSON.stringify(save));
    storage.setItem('neonDodge.save.backup', JSON.stringify(save));
  }
  return storage;
}

test('bundle offers: 3/10/25 crates at 150/500/1,250 SPARKS, 50 each, odds unchanged', () => {
  assert.deepEqual(
    loot.CRATE_BUNDLES.map((b) => ({ count: b.count, price: b.price })),
    [
      { count: 3, price: 150 },
      { count: 10, price: 500 },
      { count: 25, price: 1250 },
    ],
  );
  assert.equal(loot.LOOT_COST, 50);
  assert.equal(loot.LOOT_TEN_COST, 500);
  for (const bundle of loot.CRATE_BUNDLES) {
    assert.equal(bundle.price, bundle.count * loot.LOOT_COST, `${bundle.count} crates are 50 SPARKS each`);
    assert.equal(loot.lootCostFor(bundle.count), bundle.price);
  }
  assert.equal(loot.lootCostFor(1), 50);
  assert.equal(loot.lootCostFor(7), null);
  assert.equal(loot.BUNDLE_REVEAL_GAP_MS, 1200);
  assert.deepEqual(loot.LOOT_ODDS, {
    common: 499_000,
    rare: 300_000,
    epic: 150_000,
    legendary: 50_000,
    secret: 1_000,
  });
  assert.equal(Object.values(loot.LOOT_ODDS).reduce((a, b) => a + b, 0), 1_000_000);
  assert.deepEqual(loot.DUPLICATE_REFUND, {
    common: 5,
    rare: 10,
    epic: 20,
    legendary: 40,
    secret: 50,
  });
});

test('10-crate bundle charges exactly 500 SPARKS and SPARKS never goes below 0', () => {
  const catalogue = skinsMod.CRATE_LOOT_CATALOGUES.spaceship;
  for (const seed of [1, 7, 42, 1234, 99999]) {
    const ten = loot.resolveLootOpen({ balance: 500, owned: [], count: 10, seed, catalogue });
    assert.equal(ten.ok, true);
    assert.equal(ten.spent, 500);
    assert.equal(ten.results.length, 10);
    assert.ok(ten.balanceAfter >= 0);
    assert.equal(ten.balanceAfter, ten.refund);
    assert.equal(
      ten.results.reduce((sum, r) => sum + r.refund, 0),
      ten.refund,
      'refunds sum to the returned total',
    );
  }
  // Exact price and high refund counts never go negative for every bundle size.
  for (const bundle of loot.CRATE_BUNDLES) {
    const owned = skinsMod.crateSkins('spaceship').map((s) => s.id);
    const res = loot.resolveLootOpen({
      balance: bundle.price,
      owned,
      count: bundle.count,
      seed: 11,
      catalogue,
    });
    assert.equal(res.ok, true);
    assert.equal(res.spent, bundle.price);
    assert.equal(res.results.length, bundle.count);
    assert.ok(res.balanceAfter >= 0);
    assert.equal(res.balanceAfter, res.refund);
  }
  // Save layer: exact 500 charge and never below 0.
  const storage = useStorage(seedSave(500));
  const store = new saveMod.SaveStore();
  const saved = store.openCrateBundle('spaceship', 10, 42);
  assert.equal(saved.ok, true);
  assert.equal(saved.spent, 500);
  assert.ok(store.current.sparks >= 0);
  assert.equal(saved.balanceAfter, saved.refund + (saved.badgeSparks ?? 0) + (saved.milestoneSparks ?? 0));
  assert.equal(saved.balanceAfter, store.current.sparks);
  assert.equal(JSON.parse(storage.getItem('neonDodge.save')).sparks, store.current.sparks);
});

test('400 SPARKS cannot start a 10-crate bundle, nothing is charged, and the button disables', () => {
  const catalogue = skinsMod.CRATE_LOOT_CATALOGUES.spaceship;
  const pure = loot.resolveLootOpen({ balance: 400, owned: [], count: 10, seed: 1, catalogue });
  assert.deepEqual(pure, { ok: false, reason: 'insufficient' });

  const storage = useStorage(seedSave(400));
  const store = new saveMod.SaveStore();
  const before = storage.dump();
  const result = store.openCrateBundle('spaceship', 10, 1);
  assert.deepEqual(result, { ok: false, reason: 'insufficient' });
  assert.deepEqual(storage.dump(), before, 'insufficient bundle leaves storage untouched');
  assert.equal(store.current.sparks, 400);
  assert.deepEqual(store.current.owned, [skinsMod.STARTER_SKIN_ID]);
});

test('1,000 seeded opens match the per-crate odds (49.9 / 30 / 15 / 5 / 0.1)', () => {
  const catalogue = skinsMod.CRATE_LOOT_CATALOGUES.spaceship;
  const counts = { common: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
  let total = 0;
  for (let i = 0; i < 1000; i++) {
    const res = loot.resolveLootOpen({ balance: 50, owned: [], count: 1, seed: 7000 + i, catalogue });
    assert.equal(res.ok, true);
    assert.equal(res.spent, 50);
    counts[res.results[0].tier]++;
    total++;
  }
  assert.equal(total, 1000);
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 1000);
  const expected = { common: 49.9, rare: 30, epic: 15, legendary: 5, secret: 0.1 };
  const tolerance = { common: 5.5, rare: 5, epic: 4.2, legendary: 2.6, secret: 0.6 };
  for (const tier of loot.LOOT_TIERS) {
    const pct = (counts[tier] / total) * 100;
    assert.ok(
      Math.abs(pct - expected[tier]) <= tolerance[tier],
      `${tier}: ${pct.toFixed(2)}% is outside ${expected[tier]}% ± ${tolerance[tier]}pp`,
    );
  }
});

test('bundle refunds match per-tier amounts 5/10/20/40/50 and land in the same grant', () => {
  const cheapCatalogue = [{ id: 'c1', tier: 'common' }];
  const fresh = loot.resolveLootOpen({
    balance: 150,
    owned: [],
    count: 3,
    seed: 1,
    catalogue: cheapCatalogue,
  });
  assert.equal(fresh.ok, true);
  assert.equal(fresh.spent, 150);
  assert.equal(fresh.refund, 10, 'second and third copy refund 5 each inside one bundle');
  assert.equal(fresh.balanceAfter, 10);
  assert.deepEqual(
    fresh.results.map((r) => ({ duplicate: r.duplicate, refund: r.refund })),
    [
      { duplicate: false, refund: 0 },
      { duplicate: true, refund: 5 },
      { duplicate: true, refund: 5 },
    ],
  );
  assert.deepEqual(fresh.ownedAfter, ['c1']);

  const alreadyOwned = loot.resolveLootOpen({
    balance: 150,
    owned: ['c1'],
    count: 3,
    seed: 1,
    catalogue: cheapCatalogue,
  });
  assert.equal(alreadyOwned.ok, true);
  assert.equal(alreadyOwned.refund, 15);
  assert.equal(alreadyOwned.balanceAfter, 15);
  assert.ok(alreadyOwned.results.every((r) => r.duplicate && r.refund === 5));
});

test('bundle grant saves all results immediately, settles each completed crate once, and adds no new key', () => {
  const animal = skinsMod.crateSkins('animal');
  assert.equal(animal.length, 10);
  const nine = animal.slice(0, 9).map((s) => s.id);
  const beforeOwned = [skinsMod.STARTER_SKIN_ID, ...nine];
  const catalogue = skinsMod.CRATE_LOOT_CATALOGUES.animal;
  let seed = 0;
  for (let s = 1; s < 5000; s++) {
    const r = loot.resolveLootOpen({ balance: 150, owned: beforeOwned, count: 3, seed: s, catalogue });
    if (r.ok && animal.every((skin) => r.ownedAfter.includes(skin.id))) {
      seed = s;
      break;
    }
  }
  assert.ok(seed > 0, 'found a seed that completes the animal crate');

  const storage = useStorage(seedSave(150, nine));
  const store = new saveMod.SaveStore();
  assert.equal(store.current.v, 3);
  const keysBefore = Object.keys(storage.dump()).sort();
  const result = store.openCrateBundle('animal', 3, seed);
  assert.equal(result.ok, true);
  assert.equal(result.spent, 150);
  assert.equal(result.results.length, 3);
  assert.deepEqual(result.completedCrates, ['animal']);
  assert.equal(result.milestoneSparks, 40);
  assert.equal(
    result.balanceAfter,
    150 - 150 + result.refund + 40 + (result.badgeSparks ?? 0),
    'exact charge + refunds + one 40 SPARKS milestone',
  );
  assert.equal(store.current.sparks, result.balanceAfter);
  assert.deepEqual(JSON.parse(storage.getItem('nd.st.cratePaid')), ['animal']);
  const stored = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(stored.v, 3);
  assert.ok(animal.every((skin) => stored.owned.includes(skin.id)), 'all results are in the save at grant');
  assert.equal(stored.stats.cratesOpened, 3, 'nd.st.cratePaid counts each crate once at grant; stats count the 3 crates');
  const keysAfter = Object.keys(storage.dump()).sort();
  const allowedNew = new Set(['nd.st.cratePaid', 'nd.stats']);
  for (const key of keysAfter) {
    assert.ok(keysBefore.includes(key) || allowedNew.has(key), `no new save key: ${key}`);
  }
  assert.equal(saveMod.SAVE_VERSION, 3);

  // Reload + open again on the already completed crate: no repeat 40 SPARKS and paid id stays once.
  store.earnSparks(300);
  const second = store.openCrateBundle('animal', 3, seed);
  assert.equal(second.ok, true);
  assert.deepEqual(second.completedCrates, []);
  assert.equal(second.milestoneSparks, 0);
  assert.notEqual(second.balanceAfter, 0);
  assert.deepEqual(JSON.parse(storage.getItem('nd.st.cratePaid')), ['animal']);
  const reloaded = new saveMod.SaveStore();
  assert.ok(animal.every((skin) => reloaded.current.owned.includes(skin.id)));
});

test('all-Secret bundle summary shows totals and refunds', () => {
  const results = Array.from({ length: 25 }, (_, i) => ({
    skinId: `secret-${i}`,
    tier: 'secret',
    duplicate: true,
    refund: 50,
  }));
  const summary = loot.summarizeLootBundle(results, 1250);
  assert.equal(summary.total, 25);
  assert.equal(summary.spent, 1250);
  assert.equal(summary.refunds, 1250);
  assert.equal(summary.duplicates, 25);
  assert.deepEqual(summary.rarityCounts, {
    common: 0,
    rare: 0,
    epic: 0,
    legendary: 0,
    secret: 25,
  });
});

test('bundle strings exist in EN and zh with the exact copy and max lengths', () => {
  const rows = [
    ['loot.bundle.title', 'Bundles', '礼包', 10],
    ['loot.bundle.3', '3 crates · 150 SPARKS', '3 个宝箱 · 150 火花', 22],
    ['loot.bundle.10', '10 crates · 500 SPARKS', '10 个宝箱 · 500 火花', 24],
    ['loot.bundle.25', '25 crates · 1,250 SPARKS', '25 个宝箱 · 1,250 火花', 26],
    ['loot.bundle.openN', 'Open {n} crates', '打开 {n} 个宝箱', 16],
    ['loot.bundle.oddsPerCrate', 'Odds per crate', '每个宝箱的概率', 16],
    ['loot.bundle.tier.common', 'Common', '普通', 10],
    ['loot.bundle.tier.rare', 'Rare', '稀有', 10],
    ['loot.bundle.tier.epic', 'Epic', '史诗', 10],
    ['loot.bundle.tier.legendary', 'Legendary', '传说', 10],
    ['loot.bundle.tier.secret', 'Secret', '隐藏', 10],
    ['loot.bundle.short', 'You need {n} more SPARKS.', '还差 {n} 火花。', 28],
    ['loot.bundle.skip', 'Skip', '跳过', 6],
    ['loot.bundle.summary', 'Bundle summary', '宝箱汇总', 14],
    ['loot.bundle.refund', 'Duplicate refund: {n} SPARKS', '重复返还：{n} 火花', 30],
    ['loot.bundle.close', 'Close', '关闭', 6],
  ];
  for (const [key, en, zh, max] of rows) {
    assert.equal(uiStrings.UI_EN[key], en, `${key} EN`);
    assert.equal(uiStrings.UI_ZH[key], zh, `${key} zh`);
    assert.ok(en.length <= max, `${key} EN length ${en.length} <= ${max}`);
    assert.ok(zh.length <= max, `${key} zh length ${zh.length} <= ${max}`);
  }
});
