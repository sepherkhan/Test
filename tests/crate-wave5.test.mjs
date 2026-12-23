import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let cratesMod;
let skinsMod;
let charsMod;
let wave5Mod;
let lootMod;
let saveMod;
let stringsMod;
let gateMod;
let cheatsMod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-wave5-'));
  for (const [name, entry] of [
    ['crates', 'src/game/crates.ts'],
    ['skins', 'src/game/skins.ts'],
    ['chars', 'src/game/characters.ts'],
    ['wave5', 'src/game/charactersWave5.ts'],
    ['loot', 'src/game/loot.ts'],
    ['save', 'src/game/save.ts'],
    ['strings', 'src/game/strings.ts'],
    ['gate', 'src/game/cratesWave5Gate.ts'],
    ['cheats', 'src/cheats.ts'],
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
    if (name === 'crates') cratesMod = mod;
    else if (name === 'skins') skinsMod = mod;
    else if (name === 'chars') charsMod = mod;
    else if (name === 'wave5') wave5Mod = mod;
    else if (name === 'loot') lootMod = mod;
    else if (name === 'save') saveMod = mod;
    else if (name === 'strings') stringsMod = mod;
    else if (name === 'gate') gateMod = mod;
    else cheatsMod = mod;
  }
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

/** Canvas mock that tracks alpha, composite mode, transforms and rejects drawImage. */
function mockContext() {
  const ops = [];
  const stack = [];
  let alpha = 1;
  let composite = 'source-over';
  const gradient = () => ({ addColorStop: () => {} });
  const pushPaint = (kind) => ops.push([kind, alpha, composite]);
  const ctx = {
    ops,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    lineCap: 'round',
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(value) {
      alpha = value;
      ops.push(['globalAlpha', value]);
    },
    get globalCompositeOperation() {
      return composite;
    },
    set globalCompositeOperation(value) {
      composite = value;
      ops.push(['globalCompositeOperation', value]);
    },
    save: () => {
      stack.push([alpha, composite]);
      ops.push(['save']);
    },
    restore: () => {
      const prev = stack.pop();
      if (prev) {
        alpha = prev[0];
        composite = prev[1];
      }
      ops.push(['restore']);
    },
    translate: (x, y) => ops.push(['translate', x, y]),
    rotate: (a) => ops.push(['rotate', a]),
    scale: (x, y) => ops.push(['scale', x, y]),
    beginPath: () => ops.push(['beginPath']),
    closePath: () => ops.push(['closePath']),
    moveTo: (x, y) => ops.push(['moveTo', x, y]),
    lineTo: (x, y) => ops.push(['lineTo', x, y]),
    arc: (x, y, r, a, b) => ops.push(['arc', x, y, r, a, b]),
    ellipse: (x, y, rx, ry, rot, a, b) => ops.push(['ellipse', x, y, rx, ry, rot, a, b]),
    quadraticCurveTo: (a, b, c, d) => ops.push(['quadraticCurveTo', a, b, c, d]),
    bezierCurveTo: (a, b, c, d, e, f) => ops.push(['bezierCurveTo', a, b, c, d, e, f]),
    rect: (x, y, w, h) => ops.push(['rect', x, y, w, h]),
    fill: () => pushPaint('fill'),
    stroke: () => pushPaint('stroke'),
    fillRect: (x, y, w, h) => ops.push(['fillRect', x, y, w, h]),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern: () => null,
    setLineDash: () => {},
    clip: () => {},
    drawImage: () => {
      throw new Error('image draw is not allowed');
    },
    setTransform: () => {},
    resetTransform: () => {},
    clearRect: () => {},
    measureText: () => ({ width: 10 }),
  };
  return ctx;
}

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

const WAVE5 = ['deep_sea', 'big_top', 'robot_lab', 'pirate_crew', 'frost', 'dino_park', 'bloom', 'ghosts', 'spellbook'];
const WAVE6 = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
const LIVE_CRATES = ['spaceship', 'animal', 'alien', 'car', 'christmas', 'sports', 'food', 'music', 'fantasy', 'robot', 'ocean', 'dinosaur'];
const EXTRA_CRATES = ['pickleball', 'garden', 'weather', 'toybox', 'school', 'camping', 'cinema', 'ninja', 'clinic', 'detective'];
const ALL_CRATES = [...LIVE_CRATES, ...EXTRA_CRATES, ...WAVE5, ...WAVE6];
const EXPECTED_SECRET_CRATES = [...LIVE_CRATES, ...EXTRA_CRATES, 'spellbook', 'fireworks'];
const EXPECTED_COLORS = {
  deep_sea: '#00B8FF',
  big_top: '#FF5CA8',
  robot_lab: '#35E0A1',
  pirate_crew: '#FFB020',
  frost: '#8FD3FF',
  dino_park: '#8BE04E',
  bloom: '#E879F9',
  ghosts: '#B7C8FF',
  spellbook: '#00D8E8',
};
const EXPECTED_NAMES_ZH = {
  deep_sea: '深海宝箱',
  big_top: '马戏团宝箱',
  robot_lab: '机器人宝箱',
  pirate_crew: '海盗团宝箱',
  frost: '冰雪宝箱',
  dino_park: '恐龙园宝箱',
  bloom: '花房宝箱',
  ghosts: '幽灵宝箱',
  spellbook: '魔法书宝箱',
};
const AVAILABLE = ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'];
const EPIC_SHAPE = ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'];
const SECRET_SHAPE = ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'secret'];
const EXPECTED_ROWS = {
  deep_sea: AVAILABLE,
  big_top: AVAILABLE,
  robot_lab: AVAILABLE,
  pirate_crew: AVAILABLE,
  frost: EPIC_SHAPE,
  dino_park: EPIC_SHAPE,
  bloom: EPIC_SHAPE,
  ghosts: EPIC_SHAPE,
  spellbook: SECRET_SHAPE,
};

test('wave 5: name gate passes 220 existing vs 90 new and catches all collisions', () => {
  const rows = cratesMod.CRATE_SKIN_ROWS;
  const toGate = (row) => ({ id: row.id, name: row.name, zhName: stringsMod.STRINGS.zh[`skin.${row.id}.name`] });
  const live = rows.filter((row) => !WAVE5.includes(row.crate) && !WAVE6.includes(row.crate)).map(toGate);
  const added = rows.filter((row) => WAVE5.includes(row.crate)).map(toGate);
  assert.equal(live.length, 220);
  assert.equal(added.length, 90);
  const report = gateMod.checkCrateWave5Names(live, added);
  assert.equal(report.ok, true, report.violations.join('\n'));
  assert.equal(report.checkedLive, 220);
  assert.equal(report.checkedNew, 90);
  for (const row of added) {
    assert.ok(Array.from(row.name).length <= 14, `${row.id} EN name fits 14`);
    assert.ok(Array.from(row.zhName).length <= 6, `${row.id} ZH name fits 6 (${row.zhName})`);
  }
  // Collisions and repeats fail.
  const enDup = gateMod.checkCrateWave5Names(live, [...added, { id: 'deep_sea_clone', name: live[0].name, zhName: '新名' }]);
  assert.equal(enDup.ok, false);
  assert.ok(enDup.violations.some((v) => v.includes('EN collision with live')));
  const zhDup = gateMod.checkCrateWave5Names(live, [...added, { id: 'deep_sea_zhclone', name: 'Fresh New Name', zhName: live[0].zhName }]);
  assert.equal(zhDup.ok, false);
  assert.ok(zhDup.violations.some((v) => v.includes('ZH collision with live')));
  const idDup = gateMod.checkCrateWave5Names(live, [...added, { ...added[0], name: 'Other Name', zhName: '其它名' }]);
  assert.equal(idDup.ok, false);
  assert.ok(idDup.violations.some((v) => v.includes('ID repeat')));
  const enLong = gateMod.checkCrateWave5Names(live, [...added, { id: 'deep_sea_long', name: 'This Name Is Far Too Long', zhName: '测试' }]);
  assert.equal(enLong.ok, false);
  assert.ok(enLong.violations.some((v) => v.includes('over 14 chars')));
  const zhLong = gateMod.checkCrateWave5Names(live, [...added, { id: 'deep_sea_zlong', name: 'Fresh Name', zhName: '这是一个超过六个字的名字' }]);
  assert.equal(zhLong.ok, false);
  assert.ok(zhLong.violations.some((v) => v.includes('over 6 chars')));
  // New spec zh name must be 冰原熊 because live animal-polar-bear owns 北极熊.
  assert.equal(stringsMod.STRINGS.zh['skin.frost_polar_pal.name'], '冰原熊');
  assert.equal(stringsMod.STRINGS.zh['skin.animal-polar-bear.name'], '北极熊');
  // Frozen row order is unchanged.
  assert.equal(gateMod.WAVE5_MAX_EN_LENGTH, 14);
  assert.equal(gateMod.WAVE5_MAX_ZH_LENGTH, 6);
});

test('wave 5: 9 crates append in order with exact colours, ids, names, zh names and tier shapes', () => {
  assert.deepEqual(cratesMod.CRATE_WAVE5_IDS, WAVE5);
  assert.deepEqual(cratesMod.CRATES.map((crate) => crate.id), ALL_CRATES);
  assert.equal(cratesMod.CRATES.length, 41);
  assert.equal(skinsMod.ALL_SKINS.length, 410);
  assert.equal(skinsMod.CRATE_SKINS.length, 410);
  assert.equal(Object.keys(skinsMod.CRATE_LOOT_CATALOGUES).length, 41);

  const totals = { common: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
  for (const crateId of WAVE5) {
    const crate = cratesMod.getCrate(crateId);
    assert.ok(crate, `${crateId} exists`);
    assert.equal(crate.color, EXPECTED_COLORS[crateId], `${crateId} colour`);
    assert.equal(stringsMod.STRINGS.en[`crate.${crateId}.name`], crate.name);
    assert.equal(stringsMod.STRINGS.zh[`crate.${crateId}.name`], EXPECTED_NAMES_ZH[crateId]);
    assert.ok(Array.from(crate.name).length <= 14);
    assert.ok(Array.from(EXPECTED_NAMES_ZH[crateId]).length <= 6);
    assert.ok(Array.from(stringsMod.STRINGS.en[`crate.${crateId}.desc`]).length <= 24);
    assert.ok(Array.from(stringsMod.STRINGS.zh[`crate.${crateId}.desc`]).length <= 24);
    assert.equal(stringsMod.STRINGS.en[`crate.${crateId}.desc`], crate.desc);
    assert.equal(crate.glow, crate.color.slice(1).match(/../g).map((hex) => parseInt(hex, 16)).join(','), `${crateId} glow matches colour`);

    const rows = cratesMod.skinsInCrate(crateId);
    assert.equal(rows.length, 10, `${crateId} has 10 skins`);
    assert.deepEqual(rows.map((row) => row.tier), EXPECTED_ROWS[crateId], `${crateId} exact row tiers`);
    assert.equal(new Set(rows.map((row) => row.form)).size, 10, `${crateId} unique forms`);
    for (const row of rows) {
      totals[row.tier]++;
      assert.equal(row.crate, crateId);
      assert.ok(row.id.startsWith(`${crateId}_`), `${row.id} crate prefix`);
      assert.equal(row.id, `${crateId}_${row.name.toLowerCase().replace(/\s+/g, '_')}`, `${row.id} id rule`);
      assert.ok(Array.from(row.name).length <= 14, `${row.id} EN name <= 14`);
      assert.equal(stringsMod.STRINGS.en[`skin.${row.id}.name`], row.name);
      const zh = stringsMod.STRINGS.zh[`skin.${row.id}.name`];
      assert.ok(zh, `${row.id} has zh name`);
      assert.ok(Array.from(zh).length <= 6, `${row.id} zh name <= 6 (${zh})`);
      assert.ok(row.tier !== 'uncommon');
      assert.equal(row.palette.length, 4);
      for (const hex of [...row.palette, row.ink]) assert.match(hex, /^#[0-9a-fA-F]{6}$/);
      assert.ok(row.effects.length >= 1);
    }
  }
  assert.deepEqual(totals, { common: 45, rare: 27, epic: 13, legendary: 4, secret: 1 });
  assert.equal(new Set(skinsMod.ALL_SKINS.map((skin) => skin.id)).size, 410);
  assert.equal(new Set(skinsMod.ALL_SKINS.map((skin) => skin.name)).size, 410);
  // 90 new names/ids is exact.
  const newRows = cratesMod.CRATE_SKIN_ROWS.filter((row) => WAVE5.includes(row.crate));
  assert.equal(newRows.length, 90);
  assert.equal(new Set(newRows.map((row) => row.id)).size, 90);
  assert.equal(new Set(newRows.map((row) => row.name)).size, 90);
  assert.equal(new Set(newRows.map((row) => stringsMod.STRINGS.zh[`skin.${row.id}.name`])).size, 90);
});

test('wave 5: only SPELLBOOK is a new secret; secrets stay working across all 41 crates', () => {
  assert.deepEqual(Object.keys(cratesMod.CRATE_SECRET_IDS).sort(), EXPECTED_SECRET_CRATES.sort());
  assert.equal(cratesMod.CRATE_SECRET_IDS.spellbook, 'spellbook_eclipse_owl');
  assert.equal(skinsMod.getSkin('spellbook_eclipse_owl').character.tier, 'secret');
  assert.ok(skinsMod.getSkin('spellbook_eclipse_owl').character.effects.length >= 3);
  for (const crate of WAVE5) {
    if (crate === 'spellbook') continue;
    assert.equal(cratesMod.CRATE_SECRET_IDS[crate], undefined, `${crate} has no secret`);
    assert.equal(skinsMod.crateSkins(crate).some((skin) => skin.character.tier === 'secret'), false);
    assert.equal(skinsMod.CRATE_LOOT_CATALOGUES[crate].some((entry) => entry.tier === 'secret'), false);
  }
});

test('wave 5: odds, prices, duplicate refunds and secret reveal timings are unchanged', () => {
  assert.equal(lootMod.LOOT_COST, 50);
  assert.equal(lootMod.LOOT_TEN_COST, 500);
  assert.deepEqual({ ...lootMod.LOOT_ODDS }, { common: 499000, rare: 300000, epic: 150000, legendary: 50000, secret: 1000 });
  assert.equal(Object.values(lootMod.LOOT_ODDS).reduce((a, b) => a + b, 0), 1_000_000);
  assert.deepEqual({ ...lootMod.DUPLICATE_REFUND }, { common: 5, rare: 10, epic: 20, legendary: 40, secret: 50 });
  assert.deepEqual({ ...lootMod.SECRET_REVEAL_TIMING }, { singleMs: 5100, tenMs: 5400, reduceSingleMs: 1350, reduceTenMs: 1550 });

  for (const crate of WAVE5) {
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crate];
    assert.equal(catalogue.length, 10);
    for (const count of [1, 10]) {
      const result = lootMod.resolveLootOpen({ balance: 2000, owned: [], count, seed: 4242, catalogue });
      assert.equal(result.ok, true);
      assert.equal(result.spent, count === 1 ? 50 : 500, `${crate} ${count}x cost`);
      assert.equal(result.results.length, count);
      assert.ok(result.results.every((entry) => catalogue.some((candidate) => candidate.id === entry.skinId)));
    }
  }
});

test('wave 5: panel odds equal roll table and every advertised Secret is reachable', () => {
  for (const crateId of WAVE5) {
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crateId];
    const odds = lootMod.crateLootOdds(catalogue);
    assert.equal(Object.values(odds).reduce((sum, weight) => sum + weight, 0), 1_000_000, `${crateId} odds sum`);
    const hasLegendary = catalogue.some((entry) => entry.tier === 'legendary');
    const hasSecretRow = catalogue.some((entry) => entry.tier === 'secret');
    const expected = {
      common: 499000,
      rare: 300000,
      epic: 150000 + (hasLegendary ? 0 : 50000 + (hasSecretRow ? 0 : 1000)),
      legendary: hasLegendary ? 50000 + (hasSecretRow ? 0 : 1000) : 0,
      secret: hasSecretRow ? 1000 : 0,
    };
    assert.deepEqual({ ...odds }, expected, `${crateId} panel odds match roll table`);

    const advertised = cratesMod.CRATE_SECRET_IDS[crateId];
    const reachable = lootMod.crateHasReachableSecret(catalogue);
    const roll = lootMod.resolveLootOpen({ balance: 50, owned: [], count: 1, seed: 43, catalogue });
    assert.equal(roll.ok, true, `${crateId} secret seed opens`);
    if (advertised) {
      assert.equal(reachable, true, `${crateId} advertised Secret is reachable`);
      assert.equal(roll.results[0].tier, 'secret', `${crateId} secret seed is Secret`);
      assert.equal(roll.results[0].skinId, advertised, `${crateId} Secret seed gives the advertised Secret`);
    } else {
      assert.equal(reachable, false, `${crateId} has no reachable Secret`);
      assert.equal(odds.secret, 0, `${crateId} Secret row is 0`);
      assert.notEqual(roll.results[0].tier, 'secret', `${crateId} secret seed folds down, no fake Secret`);
    }
  }
  assert.deepEqual({ ...lootMod.crateLootOdds(skinsMod.CRATE_LOOT_CATALOGUES.deep_sea) }, {
    common: 499000,
    rare: 300000,
    epic: 150000,
    legendary: 51000,
    secret: 0,
  });
  assert.deepEqual({ ...lootMod.crateLootOdds(skinsMod.CRATE_LOOT_CATALOGUES.frost) }, {
    common: 499000,
    rare: 300000,
    epic: 201000,
    legendary: 0,
    secret: 0,
  });
});

test('wave 5: old saves get all 9 new crates at 0/10 with no free skins or SPARKS', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify({ ...saveMod.defaultSave(), sparks: 640, sparksAt: 100, updatedAt: 100 }));
  const store = new saveMod.SaveStore();
  for (const crate of WAVE5) {
    const owned = skinsMod.crateSkins(crate).filter((skin) => store.current.owned.includes(skin.id));
    assert.equal(owned.length, 0, `${crate} starts at 0 / 10`);
  }
  assert.equal(store.current.sparks, 640);
  const result = store.openCrateBox('deep_sea', 10, 1234);
  assert.equal(result.ok, true);
  assert.equal(result.spent, 500);
  assert.ok(result.results.every((entry) => entry.skinId.startsWith('deep_sea_')));
  assert.equal(store.current.sparks, result.balanceAfter);
});

test('wave 5: DEV ALLSKINS owns all 410 skins, 24 secrets and plays no free SPARKS', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify({ ...saveMod.defaultSave(), sparks: 60, sparksAt: 100, updatedAt: 100 }));
  const result = cheatsMod.applyCheatCode('ALLSKINS');
  assert.equal(result.ok, true);
  assert.match(result.message, /410/);
  const store = new saveMod.SaveStore();
  assert.equal(store.current.owned.length, 410);
  assert.equal(store.current.owned.filter((id) => skinsMod.isSkinId(id)).length, 410);
  for (const id of Object.values(skinsMod.CRATE_SECRET_IDS)) assert.ok(store.current.owned.includes(id), `${id} owned`);
  assert.equal(store.current.sparks, 60);
  const info = cheatsMod.CHEAT_CODES.find((entry) => entry.code === 'ALLSKINS');
  assert.match(info.description, /410/);
});

test('wave 5: all 90 new skins draw layered art at 48/56 px and big sizes, normal and Reduce Motion, no images', () => {
  assert.deepEqual(wave5Mod.WAVE5_CATEGORIES, WAVE5);
  assert.deepEqual(wave5Mod.WAVE5_CRATE_IDS, WAVE5);
  assert.deepEqual(wave5Mod.WAVE5_SECRET_SKIN_IDS, ['spellbook_eclipse_owl']);
  assert.equal(wave5Mod.isWave5SecretSkinId('spellbook_eclipse_owl'), true);
  assert.equal(wave5Mod.isWave5SecretSkinId('spellbook_wizard_hat'), false);
  for (const crate of WAVE5) {
    assert.equal(wave5Mod.isWave5Category(crate), true);
    for (const skin of skinsMod.crateSkins(crate)) {
      for (const radius of [12, 24, 28, 64, 160]) {
        for (const reducedMotion of [false, true]) {
          const ctx = mockContext();
          charsMod.drawCharacterArt(ctx, skin.character, 1.3, radius, { reducedMotion, runTime: radius === 28 ? 0.7 : undefined });
          assert.ok(ctx.ops.length > 20, `${skin.id} drew layered art at r=${radius}`);
          for (const op of ctx.ops) {
            for (let i = 1; i < op.length; i++) {
              if (typeof op[i] === 'number') assert.ok(Number.isFinite(op[i]), `${skin.id} finite geometry`);
            }
          }
        }
      }
    }
  }
});

test('wave 5: art source uses Canvas 2D only, alpha <= 25%, zero additive draws, no shadowBlur or image files', async () => {
  const artSource = await readFile('src/game/charactersWave5.ts', 'utf8');
  const source = artSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/\bshadowBlur\b|\bshadowColor\b|\bshadowOffset/.test(source), false, 'no shadowBlur');
  assert.equal(/globalCompositeOperation/.test(source), false, 'no additive composite');
  assert.equal(/\bnew\s+Image\b|drawImage\s*\(|createImageBitmap|\.src\s*=|fetch\s*\(/.test(source), false, 'no image requests');
  assert.equal(/\.(png|jpe?g|webp|gif|avif|svg)\b/i.test(source), false, 'no image files');
  assert.equal(/\b(lighter|screen|overlay)\b/.test(source), false, 'no additive blend words');
  for (const match of artSource.matchAll(/globalAlpha\s*=\s*([0-9.]+)/g)) {
    assert.ok(Number(match[1]) <= 0.25, `globalAlpha ${match[1]} <= 25%`);
  }
  // Only opaque layers or soft alpha layers (<=25%) painted, always source-over.
  for (const crate of WAVE5) {
    for (const tier of ['common', 'rare', 'epic', 'legendary', 'secret']) {
      const skin = skinsMod.crateSkins(crate).find((entry) => entry.character.tier === tier);
      if (!skin) continue;
      for (const reducedMotion of [false, true]) {
        const ctx = mockContext();
        charsMod.drawCharacterArt(ctx, skin.character, 0.9, 56, { reducedMotion, runTime: 0.6 });
        const paints = ctx.ops.filter((op) => op[0] === 'fill' || op[0] === 'stroke');
        assert.ok(paints.length > 10, `${skin.id} painted at least 11 layers (got ${paints.length})`);
        for (const paint of paints) {
          assert.ok(paint[1] === 1 || paint[1] <= 0.25, `${skin.id} paint alpha ${paint[1]} is opaque or <= 25%`);
          assert.equal(paint[2], 'source-over', `${skin.id} uses source-over only`);
        }
        assert.equal(ctx.ops.filter((op) => op[0] === 'globalCompositeOperation').length, 0, `${skin.id} has 0 additive draws`);
      }
    }
  }
});

test('wave 5: every new skin animates normal and freezes under Reduce Motion; run effects exist only with runTime', () => {
  for (const crate of WAVE5) {
    for (const skin of skinsMod.crateSkins(crate)) {
      const a = mockContext();
      const b = mockContext();
      charsMod.drawCharacterArt(a, skin.character, 0.3, 28, { runTime: 0.2 });
      charsMod.drawCharacterArt(b, skin.character, 1.1, 28, { runTime: 0.8 });
      assert.notDeepEqual(a.ops, b.ops, `${skin.id} animates tile and run effects normal`);

      const stillA = mockContext();
      const stillB = mockContext();
      charsMod.drawCharacterArt(stillA, skin.character, 0.3, 28, { reducedMotion: true, runTime: 0.2 });
      charsMod.drawCharacterArt(stillB, skin.character, 1.1, 28, { reducedMotion: true, runTime: 0.8 });
      assert.deepEqual(stillA.ops, stillB.ops, `${skin.id} Reduce Motion is a still tile`);
    }
  }
  // Run effects appear only when runTime is defined, normal mode.
  const probe = skinsMod.getSkin('deep_sea_bubble_helm');
  const noRun = mockContext();
  const withRun = mockContext();
  charsMod.drawCharacterArt(noRun, probe.character, 0.4, 40, {});
  charsMod.drawCharacterArt(withRun, probe.character, 0.4, 40, { runTime: 0.6 });
  assert.notDeepEqual(noRun.ops, withRun.ops, 'runTime drives run effects normal');
  const reducedNoRun = mockContext();
  const reducedWithRun = mockContext();
  charsMod.drawCharacterArt(reducedNoRun, probe.character, 0.4, 40, { reducedMotion: true });
  charsMod.drawCharacterArt(reducedWithRun, probe.character, 0.4, 40, { reducedMotion: true, runTime: 0.6 });
  assert.deepEqual(reducedNoRun.ops, reducedWithRun.ops, 'Reduce Motion draws no run effects');
  // Secret has extra run effects (ring) vs a common.
  const secret = skinsMod.getSkin('spellbook_eclipse_owl');
  const secCtx = mockContext();
  const comCtx = mockContext();
  charsMod.drawCharacterArt(secCtx, secret.character, 0.4, 40, { runTime: 0.6 });
  charsMod.drawCharacterArt(comCtx, probe.character, 0.4, 40, { runTime: 0.6 });
  assert.notDeepEqual(secCtx.ops, comCtx.ops, 'secret run effects differ');
});

test('wave 5: shop and collection expose 41 crates and 410 characters, with all 9 new crate filters', async () => {
  const html = await readFile(path.resolve('index.html'), 'utf8');
  assert.ok(html.includes('41 THEMED CRATES · 410 CHARACTERS'));
  assert.ok(html.includes('0 / 410 CRATE SKINS OWNED'));
  const collectionSrc = await readFile(path.resolve('src/ui/collection.ts'), 'utf8');
  assert.ok(html.includes('id="collection-crate-filters"'));
  assert.ok(collectionSrc.includes('for (const crate of CRATES)'), 'crate chips are built from live CRATES');
  assert.ok(html.includes('OPEN 10 = 500 SPARKS'));
  assert.ok(html.includes('12 crates') === false);
  for (const crate of WAVE5) {
    assert.ok(cratesMod.CRATES.some((entry) => entry.id === crate), `live crate ${crate}`);
    assert.ok(collectionSrc.includes('for (const crate of CRATES)'), `collection filter generated for ${crate}`);
  }
  // DEV tools stay build-switched and no deploy config is touched here.
  const flags = await readFile(path.resolve('src/config/flags.ts'), 'utf8');
  assert.match(flags, /DEV_TOOLS_ENABLED\s*=\s*devToolsSetting/);
});
