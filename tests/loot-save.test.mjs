import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let saveMod;
let skinsMod;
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
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-loot-save-'));
  for (const [name, entry] of [
    ['save', 'src/game/save.ts'],
    ['skins', 'src/game/skins.ts'],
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
    if (name === 'save') saveMod = await import(pathToFileURL(outfile).href);
    else skinsMod = await import(pathToFileURL(outfile).href);
  }
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function seedSave(sparks, owned = []) {
  const base = saveMod.defaultSave();
  return {
    ...base,
    sparks,
    sparksAt: 100,
    owned: [...new Set([...base.owned, ...owned])],
    skin: base.skin,
    skinAt: 100,
    updatedAt: 100,
  };
}

const WAVE6 = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
const ALL_CRATES = ['spaceship', 'animal', 'alien', 'car', 'christmas', 'sports', 'food', 'music', 'fantasy', 'robot', 'ocean', 'dinosaur', ...WAVE6];
const WAVE6_SHAPES = {
  volcano: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
  arcade: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
  desert: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
  knight: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
  jungle: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
  clock_tower: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'],
  dream: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'],
  puzzle: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'],
  night_market: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'],
  fireworks: ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'secret'],
};

test('CRATE crates: 22 themed crates x 10 character skins with exact tier shape', () => {
  const crates = skinsMod.CRATE_SKINS;
  assert.equal(crates.length, 220);
  assert.deepEqual(skinsMod.COLLECTION_SOURCE_COUNTS, { crate: 220 });
  assert.equal(skinsMod.ALL_SKINS.length, 220);
  assert.equal(skinsMod.COLLECTION_SKINS.length, 220);
  assert.equal(skinsMod.SKINS.length, 220);
  assert.equal(new Set(skinsMod.ALL_SKINS.map((s) => s.id)).size, 220, 'all 220 crate skin ids are unique');
  assert.equal(new Set(crates.map((s) => s.id)).size, 220);
  assert.equal(new Set(crates.map((s) => s.name)).size, 220);

  const globalCounts = { common: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
  for (const crate of ALL_CRATES) {
    const skins = skinsMod.crateSkins(crate);
    assert.equal(skins.length, 10, `${crate} has 10 skins`);
    const counts = { common: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
    for (const skin of skins) {
      assert.equal(skin.source, 'crate');
      assert.equal(skin.crate, crate);
      assert.equal(skin.style, 'character');
      assert.ok(skin.character, `${skin.id} has a character spec`);
      assert.equal(skin.character.category, crate);
      assert.ok(skin.character.form.length > 0);
      assert.ok([4, 5].includes(skin.character.palette.length));
      for (const hex of skin.character.palette) assert.match(hex, /^#[0-9a-fA-F]{6}$/);
      assert.ok(['common', 'rare', 'epic', 'legendary', 'secret'].includes(skin.character.tier));
      assert.notEqual(skin.character.tier, 'uncommon');
      assert.equal(skin.collectionTier, skin.character.tier);
      counts[skin.character.tier]++;
      globalCounts[skin.character.tier]++;
      if (skin.character.tier === 'secret') {
        assert.ok((skin.character.effects?.length ?? 0) >= 3, `${skin.id} secret has crazy effects`);
      }
    }
    if (WAVE6.includes(crate)) {
      const expected = WAVE6_SHAPES[crate];
      assert.deepEqual(skins.map((s) => s.character.tier), expected, `${crate} wave 6 tier shape`);
    } else {
      assert.deepEqual(counts, { common: 3, rare: 2, epic: 2, legendary: 2, secret: 1 }, `${crate} tier shape`);
    }
    const secrets = skins.filter((s) => s.character.tier === 'secret');
    if (crate === 'fireworks') {
      assert.equal(secrets.length, 1);
      assert.equal(secrets[0].id, 'fireworks_eclipse_comet');
      assert.equal(skinsMod.CRATE_SECRET_IDS[crate], secrets[0].id);
    } else if (WAVE6.includes(crate)) {
      assert.equal(secrets.length, 0);
      assert.equal(skinsMod.CRATE_SECRET_IDS[crate], undefined);
    } else {
      assert.equal(secrets.length, 1);
      assert.equal(secrets[0].id, skinsMod.CRATE_SECRET_IDS[crate]);
    }
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crate];
    assert.equal(catalogue.length, 10);
    if (secrets.length > 0) assert.ok(catalogue.some((e) => e.id === secrets[0].id && e.tier === 'secret'));
    assert.ok(catalogue.every((e) => skins.some((s) => s.id === e.id)));
  }
  assert.deepEqual(globalCounts, { common: 86, rare: 54, epic: 38, legendary: 29, secret: 13 });
  assert.equal(skinsMod.getSkin('xmas-santa').name, 'SANTA');
  assert.equal(skinsMod.getSkin('xmas-santa').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('ship-void-star').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('animal-aurora-whale').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('alien-xeno-queen').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('car-phantom-racer').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('sport_champ').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('food_goldchef').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('music_gold').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('fantasy_fairyqueen').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('robot_core').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('ocean_kraken').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('dino_trexking').character.tier, 'secret');
});

test('old box, shop, level and event skins are fully removed from the catalogue', () => {
  assert.equal(skinsMod.LEGACY_SKINS, undefined);
  assert.equal(skinsMod.EVENT_SKINS, undefined);
  assert.equal(skinsMod.LEVEL_SKINS, undefined);
  assert.equal(skinsMod.BOX_SKIN_COUNTS, undefined);
  const oldIds = ['classic', 'ember', 'volt', 'aurora', 'nova', 'box-pixa', 'box_307', 'box-glow-owl', 'level-1'];
  for (const id of oldIds) {
    assert.equal(skinsMod.isSkinId(id), false, `${id} is removed from the catalogue`);
  }
  for (const skin of skinsMod.ALL_SKINS) {
    assert.equal(skin.source, 'crate');
    assert.equal(skin.style, 'character');
    assert.equal(skin.box, undefined);
  }
  for (const [crate, catalogue] of Object.entries(skinsMod.CRATE_LOOT_CATALOGUES)) {
    assert.equal(catalogue.length, 10, `${crate} crate has 10 skins`);
  }
  assert.equal(skinsMod.getSkin('box-pixa').id, skinsMod.STARTER_SKIN_ID);
});

test('ALL_SKINS includes every crate secret for ALLSKINS', () => {
  for (const id of Object.values(skinsMod.CRATE_SECRET_IDS)) {
    assert.ok(skinsMod.ALL_SKINS.some((s) => s.id === id), `${id} is in ALL_SKINS`);
  }
  assert.equal(skinsMod.ALL_SKINS.some((s) => s.source === 'legacy'), false);
});

test('openCrateBox(10) is one atomic read-merge-write for the selected crate and charges 500 once', () => {
  for (const crate of ALL_CRATES) {
    const storage = memoryStorage();
    globalThis.window = { localStorage: storage };
    storage.setItem('neonDodge.save', JSON.stringify(seedSave(1000)));
    const store = new saveMod.SaveStore();
    const realSet = storage.setItem;
    let saveWrites = 0;
    storage.setItem = (key, value) => {
      if (key === 'neonDodge.save') saveWrites++;
      realSet(key, value);
    };
    const result = store.openCrateBox(crate, 10, 123456);
    assert.equal(result.ok, true, crate);
    assert.equal(result.spent, 500);
    assert.equal(result.results.length, 10);
    assert.equal(saveWrites, 1, '10x open must persist exactly once');
    assert.equal(result.balanceAfter, 1000 - 500 + result.refund);
    assert.equal(store.current.sparks, result.balanceAfter);
    const stored = JSON.parse(storage.getItem('neonDodge.save'));
    assert.equal(stored.sparks, result.balanceAfter);
    const crateIds = new Set(skinsMod.crateSkins(crate).map((s) => s.id));
    assert.ok(result.results.every((r) => crateIds.has(r.skinId)), `${crate} only yields its own skins`);
    const expectedOwned = new Set([skinsMod.STARTER_SKIN_ID, ...result.results.map((r) => r.skinId)]);
    assert.equal(result.ownedAfter.length, expectedOwned.size);
    for (const id of expectedOwned) assert.ok(stored.owned.includes(id));
    assert.ok(stored.owned.every((id) => skinsMod.isSkinId(id)), 'no retired skin ids are written');
    assert.ok(result.results.every((r) => typeof r.duplicate === 'boolean'));
    assert.equal(result.refund, result.results.reduce((sum, r) => sum + r.refund, 0));
  }
});

test('openLootBox wrapper keeps opening the SPACESHIP crate and rejects invalid crates', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify(seedSave(500)));
  const store = new saveMod.SaveStore();
  const result = store.openLootBox(1, 42);
  assert.equal(result.ok, true);
  assert.equal(result.spent, 50);
  assert.ok(skinsMod.crateSkins('spaceship').some((s) => s.id === result.results[0].skinId));
  const bad = store.openCrateBox('bogus', 1, 42);
  assert.deepEqual(bad, { ok: false, reason: 'insufficient' });
  assert.equal('openPremiumBox' in store, false, 'premium crate API is removed');
});

test('a second identical 10x batch refunds every duplicate and never double-charges', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify(seedSave(5000)));
  const store = new saveMod.SaveStore();
  const first = store.openCrateBox('animal', 10, 777);
  assert.equal(first.ok, true);
  const afterFirst = store.current.sparks;
  const second = store.openCrateBox('animal', 10, 777);
  assert.equal(second.ok, true);
  assert.equal(second.spent, 500);
  assert.ok(second.results.every((r) => r.duplicate));
  assert.ok(second.refund > 0);
  assert.equal(second.balanceAfter, afterFirst - 500 + second.refund);
  assert.equal(store.current.sparks, second.balanceAfter);
  assert.deepEqual(store.current.owned, first.ownedAfter);
});

test('insufficient balance leaves storage and owned skins untouched', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const initial = JSON.stringify(seedSave(499));
  storage.setItem('neonDodge.save', initial);
  const store = new saveMod.SaveStore();
  const before = storage.dump();
  const result = store.openCrateBox('car', 10, 1);
  assert.deepEqual(result, { ok: false, reason: 'insufficient' });
  assert.deepEqual(storage.dump(), before);
  assert.equal(store.current.sparks, 499);
  assert.deepEqual(store.current.owned, [skinsMod.STARTER_SKIN_ID]);
});

test('old saves drop retired skin ids quietly on load and keep sparks and settings', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const old = seedSave(900, ['box-pixa', 'box-glow-owl', 'ship-void-star', 'classic']);
  old.premiumPity = 7;
  old.premiumPityAt = 123;
  old.skin = 'box-pixa';
  old.skinAt = 500;
  old.volume = 64;
  old.ballSpeed = 130;
  storage.setItem('neonDodge.save', JSON.stringify(old));
  const store = new saveMod.SaveStore();
  assert.equal(store.storageIssue, 'none');
  assert.equal(store.current.owned.includes('box-pixa'), false);
  assert.equal(store.current.owned.includes('box-glow-owl'), false);
  assert.equal(store.current.owned.includes('classic'), false);
  assert.ok(store.current.owned.includes('ship-void-star'));
  assert.ok(store.current.owned.includes(skinsMod.STARTER_SKIN_ID));
  assert.equal(store.current.skin, skinsMod.STARTER_SKIN_ID);
  assert.equal(store.current.sparks, 900);
  assert.equal(store.current.volume, 64);
  assert.equal(store.current.ballSpeed, 130);
  // Both save slots were quietly cleaned on load.
  const stored = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(stored.owned.includes('box-pixa'), false);
  assert.equal(stored.owned.includes('box-glow-owl'), false);
  assert.ok(stored.owned.includes('ship-void-star'));
  assert.equal(stored.skin, skinsMod.STARTER_SKIN_ID);
  assert.equal(JSON.parse(storage.getItem('neonDodge.save.backup')).owned.includes('box-pixa'), false);
  // Opening a crate still works after loading the old save.
  const result = store.openCrateBox('christmas', 1, 5);
  assert.equal(result.ok, true);
  assert.equal(store.current.sparks, 900 - 50 + result.refund);
});

test('partial reset keeps owned crate skins; full reset removes them', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify(seedSave(800, ['box-pixa', 'box-glow-owl', 'ship-void-star'])));
  const store = new saveMod.SaveStore();
  assert.equal(store.current.owned.includes('box-pixa'), false);
  assert.ok(store.current.owned.includes('ship-void-star'));
  const partial = store.resetProgress(false);
  assert.equal(partial.owned.includes('box-pixa'), false);
  assert.equal(partial.owned.includes('box-glow-owl'), false);
  assert.ok(partial.owned.includes('ship-void-star'));
  assert.ok(partial.owned.includes(skinsMod.STARTER_SKIN_ID));
  const full = store.resetProgress(true);
  assert.equal(full.owned.includes('box-pixa'), false);
  assert.equal(full.owned.includes('ship-void-star'), false);
  assert.deepEqual(full.owned, [skinsMod.STARTER_SKIN_ID]);
});
