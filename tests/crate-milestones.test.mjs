import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let milestones;
let cratesMod;
let skinsMod;
let saveMod;
let tempDir;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    dump: () => Object.fromEntries(data),
  };
}

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-crate-milestones-'));
  for (const [name, entry] of [
    ['milestones', 'src/game/crateMilestones.ts'],
    ['crates', 'src/game/crates.ts'],
    ['skins', 'src/game/skins.ts'],
    ['save', 'src/game/save.ts'],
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
    if (name === 'milestones') milestones = mod;
    else if (name === 'crates') cratesMod = mod;
    else if (name === 'skins') skinsMod = mod;
    else saveMod = mod;
  }
});

after(async () => {
  delete globalThis.window;
  await rm(tempDir, { recursive: true, force: true });
});

function fullCrateOwned(crateId) {
  return new Set(skinsMod.crateSkins(crateId).map((skin) => skin.id));
}

test('crate milestones: 41 crates, 40 each, max 1,640 SPARKS and never paid twice', () => {
  assert.equal(cratesMod.CRATES.length, 41);
  assert.equal(milestones.CRATE_MILESTONE_COUNT, 41);
  assert.equal(milestones.CRATE_MILESTONE_SPARKS, 40);
  assert.equal(milestones.CRATE_MILESTONE_MAX_SPARKS, 1640);

  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const save = new saveMod.SaveStore();
  save.earnSparks(500);
  const start = save.current.sparks;
  const allOwned = new Set(skinsMod.ALL_SKINS.map((skin) => skin.id));
  let paid = new Set();
  let total = 0;

  for (const crate of cratesMod.CRATES) {
    const first = milestones.claimCrateMilestone(crate.id, allOwned, paid);
    assert.equal(first.ok, true, `${crate.id} pays once`);
    assert.equal(first.paid, 40);
    assert.equal(first.sparks, 40);
    assert.equal(first.reason, 'claimed');
    paid = first.paidSet;
    total += first.paid;
    save.grantCrateMilestoneSparks(first.sparks);

    // Tap again after claim = +0 and the paid set does not change.
    const again = milestones.claimCrateMilestone(crate.id, allOwned, paid);
    assert.equal(again.ok, false, `${crate.id} second tap pays 0`);
    assert.equal(again.paid, 0);
    assert.equal(again.sparks, 0);
    assert.equal(again.reason, 'paid');
    assert.equal(again.paidSet.size, paid.size);
  }

  assert.equal(total, 1640);
  assert.equal(paid.size, 41);
  assert.equal(save.current.sparks, start + 1640);
  assert.equal(save.current.stats.sparksEarned, 500, 'milestone SPARKS are not counted as run earnings');

  milestones.writeCratePaid(paid);
  const storedRaw = JSON.parse(storage.getItem('nd.st.cratePaid'));
  assert.ok(Array.isArray(storedRaw));
  assert.equal(storedRaw.length, 41);
  assert.equal(new Set(storedRaw).size, 41);
  assert.deepEqual([...milestones.readCratePaid()].sort(), [...paid].sort());

  // Reload: paid crate ids keep paying 0 and the balance stays put.
  const reloaded = new saveMod.SaveStore();
  assert.equal(reloaded.current.sparks, start + 1640);
  const reloadedPaid = milestones.readCratePaid();
  assert.equal(milestones.claimCrateMilestone('animal', allOwned, reloadedPaid).paid, 0);
  assert.equal(reloaded.current.sparks, start + 1640);
});

test('crate milestones: secret skins never count toward another crate 10, and a full crate pays later', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const target = cratesMod.CRATES.find((crate) => !skinsMod.CRATE_SECRET_IDS[crate.id]);
  assert.ok(target, 'a crate without a seal exists');
  const roster = skinsMod.crateSkins(target.id);
  assert.equal(roster.length, 10);
  const nine = new Set(roster.slice(0, 9).map((skin) => skin.id));

  // Own every one of the 24 secret/seal ids from the rest of the catalogue plus 9 of the 10 skins.
  const allSecretIds = Object.values(skinsMod.CRATE_SECRET_IDS);
  assert.equal(allSecretIds.length, 24);
  const withSecrets = new Set([...nine, ...allSecretIds]);
  const partial = milestones.crateMilestoneProgress(target.id, withSecrets);
  assert.equal(partial.owned, 9);
  assert.equal(partial.complete, false);
  const blocked = milestones.claimCrateMilestone(target.id, withSecrets, new Set());
  assert.equal(blocked.ok, false);
  assert.equal(blocked.paid, 0);
  assert.equal(blocked.reason, 'locked');

  // Own the 10th crate skin: now 10/10 and the one-time claim pays 40.
  const full = new Set([...withSecrets, roster[9].id]);
  assert.equal(milestones.crateMilestoneProgress(target.id, full).owned, 10);
  assert.equal(milestones.crateMilestoneProgress(target.id, full).complete, true);
  const claim = milestones.claimCrateMilestone(target.id, full, new Set());
  assert.equal(claim.ok, true);
  assert.equal(claim.paid, 40);
  assert.equal(claim.reason, 'claimed');
});

test('crate milestones: old-save migration marks full crates paid with +0 SPARKS and keeps Claimed on reload', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const save = new saveMod.SaveStore();
  save.earnSparks(500);
  const beforeSparks = save.current.sparks;
  const beforeEarned = save.current.stats.sparksEarned;
  const owned = fullCrateOwned('animal');

  // Old save: no nd.st.cratePaid key and no migration marker yet.
  assert.equal(storage.getItem('nd.st.cratePaid'), null);
  const migrated = milestones.migrateCratePaid(owned, new Set());
  assert.deepEqual(migrated.migrated, ['animal']);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.paid.has('animal'), true);

  const paid = milestones.loadCrateMilestones(owned);
  assert.equal(paid.has('animal'), true);
  assert.deepEqual(JSON.parse(storage.getItem('nd.st.cratePaid')), ['animal']);
  assert.equal(save.current.sparks, beforeSparks, 'old-save migration pays +0 SPARKS');
  assert.equal(save.current.stats.sparksEarned, beforeEarned);
  assert.equal(milestones.claimCrateMilestone('animal', owned, paid).paid, 0);
  assert.equal(save.current.sparks, beforeSparks, 'Claimed crate stays at +0 after reload');

  // Marker exists now: a crate that reaches 10/10 later stays ready until claimed.
  const laterStorage = memoryStorage();
  globalThis.window = { localStorage: laterStorage };
  milestones.loadCrateMilestones(new Set()); // first load with no full crate writes the marker
  const laterOwned = fullCrateOwned('music');
  const loadedLater = milestones.loadCrateMilestones(laterOwned);
  assert.equal(loadedLater.has('music'), false, 'new completion is never auto-claimed on reload');
  assert.equal(laterStorage.getItem('nd.st.cratePaid'), null);
  const ready = milestones.claimCrateMilestone('music', laterOwned, loadedLater);
  assert.equal(ready.ok, true);
  assert.equal(ready.paid, 40);
  milestones.writeCratePaid(ready.paidSet);
  assert.deepEqual(JSON.parse(laterStorage.getItem('nd.st.cratePaid')), ['music']);

  // Reload after claiming stays Claimed and never pays again.
  globalThis.window = { localStorage: laterStorage };
  const reloadedPaid = milestones.loadCrateMilestones(laterOwned);
  assert.equal(reloadedPaid.has('music'), true);
  assert.equal(milestones.claimCrateMilestone('music', laterOwned, reloadedPaid).paid, 0);
});

test('crate milestones: nd.st.cratePaid sanitizes arrays and maps, rejects unknown ids, and never auto-pays locked crates', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const fromArray = milestones.sanitizeCratePaid(['animal', 'animal', 'bogus', 42, null]);
  assert.deepEqual([...fromArray], ['animal']);
  const fromMap = milestones.sanitizeCratePaid({ animal: true, spaceship: 1, food: false, bogus: true, music: 1700000000 });
  assert.deepEqual([...fromMap].sort(), ['animal', 'music', 'spaceship']);
  const clean = milestones.sanitizeCratePaid(null);
  assert.equal(clean.size, 0);

  const written = milestones.writeCratePaid(['music', 'animal', 'bogus', 'animal']);
  assert.deepEqual(written, ['animal', 'music']);
  assert.deepEqual(JSON.parse(storage.getItem('nd.st.cratePaid')), ['animal', 'music']);

  const locked = milestones.claimCrateMilestone('alien', new Set(), new Set());
  assert.equal(locked.ok, false);
  assert.equal(locked.paid, 0);
  assert.equal(locked.reason, 'locked');
  assert.equal(storage.getItem('nd.st.cratePaid'), '["animal","music"]', 'locked taps never change paid storage');

  // All 41 crates with ALLSKINS complete and the header count reaches 41/41.
  const allOwned = new Set(skinsMod.ALL_SKINS.map((skin) => skin.id));
  assert.equal(milestones.milestonesCompletedCount(allOwned), 41);
  assert.equal(milestones.completedCrateIds(allOwned).length, 41);
  assert.equal(milestones.milestonesCompletedCount(new Set()), 0);
});
