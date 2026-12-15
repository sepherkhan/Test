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

function seedSave(sparks, owned = ['classic']) {
  const base = saveMod.defaultSave();
  return {
    ...base,
    sparks,
    sparksAt: 100,
    owned: [...new Set([...base.owned, ...owned])],
    skin: 'classic',
    skinAt: 100,
    updatedAt: 100,
  };
}

test('306 box skins: unique ids/names, exact tier totals, all shapes and trails, PIXA mythic', () => {
  const all = skinsMod.BOX_SKINS;
  assert.equal(all.length, 306);
  assert.equal(new Set(all.map((s) => s.id)).size, 306);
  assert.equal(new Set(all.map((s) => s.name)).size, 306);
  const counts = {};
  for (const skin of all) {
    const tier = skin.box.tier;
    counts[tier] = (counts[tier] ?? 0) + 1;
    assert.ok(skin.box.palette.length >= 3 && skin.box.palette.length <= 4);
    for (const hex of skin.box.palette) assert.match(hex, /^#[0-9a-f]{6}$/);
    assert.ok(skin.box.shape);
    assert.ok(skin.box.trail);
  }
  // 160 + 80 + 40 + 10 + 3 + 1 = 294; the extra 12 keep the requested 306 total in common.
  assert.deepEqual(counts, { common: 172, uncommon: 80, rare: 40, epic: 10, red: 3, mythic: 1 });
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 306);
  const shapes = new Set(all.map((s) => s.box.shape));
  const trails = new Set(all.map((s) => s.box.trail));
  assert.equal(shapes.size, 21);
  assert.equal(trails.size, 25);
  const pixa = all.find((s) => s.id === 'box-pixa');
  assert.equal(pixa.name, 'PIXA');
  assert.equal(pixa.box.tier, 'mythic');
  assert.equal(pixa.box.shape, 'creature');
  assert.equal(pixa.style, 'box');
  // Existing shop skins stay exactly 13 and are not box skins.
  assert.equal(skinsMod.SKINS.length, 13);
  assert.ok(skinsMod.SKINS.every((s) => !s.box));
});

test('openLootBox(10) is one atomic read-merge-write and charges 500 once', () => {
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
  const result = store.openLootBox(10, 123456);
  assert.equal(result.ok, true);
  assert.equal(result.spent, 500);
  assert.equal(result.results.length, 10);
  assert.equal(saveWrites, 1, '10x open must persist exactly once');
  assert.equal(result.balanceAfter, 1000 - 500 + result.refund);
  assert.equal(store.current.sparks, result.balanceAfter);
  const stored = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(stored.sparks, result.balanceAfter);
  const uniqueNew = new Set(result.results.map((r) => r.skinId)).size;
  assert.equal(result.ownedAfter.length, 1 + uniqueNew);
  for (const id of result.results.map((r) => r.skinId)) assert.ok(stored.owned.includes(id));
  assert.ok(result.results.every((r) => typeof r.duplicate === 'boolean'));
  assert.equal(result.refund, result.results.reduce((sum, r) => sum + r.refund, 0));
});

test('a second identical 10x batch refunds every duplicate and never double-charges', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify(seedSave(5000)));
  const store = new saveMod.SaveStore();
  const first = store.openLootBox(10, 777);
  assert.equal(first.ok, true);
  const afterFirst = store.current.sparks;
  const second = store.openLootBox(10, 777);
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
  const result = store.openLootBox(10, 1);
  assert.deepEqual(result, { ok: false, reason: 'insufficient' });
  assert.deepEqual(storage.dump(), before);
  assert.equal(store.current.sparks, 499);
  assert.deepEqual(store.current.owned, ['classic']);
});

test('partial reset keeps box skins; full reset removes them', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify(seedSave(800, ['box-pixa', 'box-glow-owl'])));
  const store = new saveMod.SaveStore();
  assert.ok(store.current.owned.includes('box-pixa'));
  const partial = store.resetProgress(false);
  assert.ok(partial.owned.includes('box-pixa'));
  assert.ok(partial.owned.includes('box-glow-owl'));
  const full = store.resetProgress(true);
  assert.equal(full.owned.includes('box-pixa'), false);
  assert.equal(full.owned.includes('box-glow-owl'), false);
});
