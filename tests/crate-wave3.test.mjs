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
let wave3Mod;
let lootMod;
let saveMod;
let stringsMod;
let gateMod;
let cheatsMod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-wave3-'));
  for (const [name, entry] of [
    ['crates', 'src/game/crates.ts'],
    ['skins', 'src/game/skins.ts'],
    ['chars', 'src/game/characters.ts'],
    ['wave3', 'src/game/charactersWave3.ts'],
    ['loot', 'src/game/loot.ts'],
    ['save', 'src/game/save.ts'],
    ['strings', 'src/game/strings.ts'],
    ['gate', 'src/game/cratesWave3Gate.ts'],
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
    else if (name === 'wave3') wave3Mod = mod;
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

const WAVE3 = ['ocean', 'dinosaur'];
const PICKLEBALL = ['pickleball'];
const WAVE4 = ['garden', 'weather', 'toybox', 'school'];
const WAVE4B = ['camping', 'cinema', 'ninja', 'clinic', 'detective'];
const WAVE5 = ['deep_sea', 'big_top', 'robot_lab', 'pirate_crew', 'frost', 'dino_park', 'bloom', 'ghosts', 'spellbook'];
const WAVE6 = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
const WAVE3_LIVE = ['spaceship', 'animal', 'alien', 'car', 'christmas', 'sports', 'food', 'music', 'fantasy', 'robot'];
const LIVE_12 = WAVE3_LIVE;
const ALL_CRATES = [...LIVE_12, ...WAVE3, ...PICKLEBALL, ...WAVE4, ...WAVE4B, ...WAVE5, ...WAVE6];

const EXPECTED_NAMES = {
  ocean_bubbleray: ['Bubble Ray', '泡泡鳐鱼'],
  ocean_coralcrab: ['Coral Crab', '珊瑚螃蟹'],
  ocean_tidepony: ['Tide Pony', '潮汐海马'],
  ocean_reefturtle: ['Reef Turtle', '礁石海龟'],
  ocean_lanternfish: ['Lantern Fish', '提灯鱼'],
  ocean_coralguardian: ['Coral Guardian', '珊瑚守卫'],
  ocean_pearlbloom: ['Pearl Bloom', '珍珠巨蚌'],
  ocean_stormeel: ['Storm Eel', '雷电海鳗'],
  ocean_icebergtitan: ['Iceberg Titan', '冰山巨人'],
  ocean_kraken: ['Giant Kraken', '巨型海妖'],
  dino_hatchling: ['Egg Hatchling', '破壳小恐龙'],
  dino_leafstego: ['Leaf Stego', '树叶剑龙'],
  dino_trihorn: ['Trihorn Tot', '三角龙宝宝'],
  dino_swiftclaw: ['Swift Claw', '迅捷迅猛龙'],
  dino_skypterry: ['Sky Pterry', '天空翼龙'],
  dino_mossback: ['Mossback', '苔藓巨龙'],
  dino_magmashell: ['Magma Shell', '熔岩甲龙'],
  dino_sailspino: ['Sail Spino', '帆背棘龙'],
  dino_prismhorn: ['Prism Horn', '水晶角龙'],
  dino_trexking: ['T-Rex King', '霸王龙国王'],
};

const EXPECTED_TIERS = {
  ocean: ['common', 'common', 'common', 'rare', 'rare', 'epic', 'epic', 'legendary', 'legendary', 'secret'],
  dinosaur: ['common', 'common', 'common', 'rare', 'rare', 'epic', 'epic', 'legendary', 'legendary', 'secret'],
};

test('wave 3: name and duplicate gate passes live 100 vs new 20 and catches collisions', () => {
  const rows = cratesMod.CRATE_SKIN_ROWS;
  const baseCrates = LIVE_12;
  const live = rows
    .filter((row) => WAVE3_LIVE.includes(row.crate))
    .map((row) => ({ id: row.id, name: row.name, zhName: stringsMod.STRINGS.zh[`skin.${row.id}.name`] }));
  const added = rows
    .filter((row) => WAVE3.includes(row.crate))
    .map((row) => ({ id: row.id, name: row.name, zhName: stringsMod.STRINGS.zh[`skin.${row.id}.name`] }));
  const report = gateMod.checkCrateWave3Names(live, added, { requireLiveCount: 100, requireAddedCount: 20 });
  assert.equal(report.ok, true, report.violations.join('\n'));
  assert.equal(report.checkedLive, 100);
  assert.equal(report.checkedNew, 20);
  for (const row of added) {
    assert.ok(Array.from(row.name).length <= 14, `${row.id} EN name fits 14 chars`);
    assert.ok(Array.from(row.zhName).length <= 14, `${row.id} ZH name fits 14 chars`);
  }
  // Normalization rules.
  assert.equal(gateMod.normalizeEnName('  Bubble   Ray \t'), 'bubble ray');
  assert.equal(gateMod.normalizeZhName(' 泡 泡，鳐鱼！ '), '泡泡鳐鱼');
  // A duplicate of a live name, a ZH duplicate and an ID repeat must fail.
  const clone = { ...added[0], id: 'ocean_testclone', name: live[0].name, zhName: '新名字' };
  const zhClone = { ...added[1], id: 'ocean_testzh', name: 'Fresh New Name', zhName: live[0].zhName };
  const bad = gateMod.checkCrateWave3Names(live, [...added, clone, zhClone]);
  assert.equal(bad.ok, false);
  assert.ok(bad.violations.some((v) => v.includes('EN collision with live')));
  assert.ok(bad.violations.some((v) => v.includes('ZH collision with live')));
  const dupEn = gateMod.checkCrateWave3Names(live, [...added, { id: 'ocean_dup', name: '  bubble   ray ', zhName: '重复测试' }]);
  assert.equal(dupEn.ok, false);
  const repeatId = gateMod.checkCrateWave3Names(live, [...added, { ...added[0], name: 'Other Name', zhName: '其它名字' }]);
  assert.equal(repeatId.ok, false);
  const tooLong = gateMod.checkCrateWave3Names(live, [...added, { id: 'ocean_long', name: 'This Name Is Far Too Long', zhName: '太长的名字超过了十四个字限制' }]);
  assert.equal(tooLong.ok, false);
  assert.ok(tooLong.violations.some((v) => v.includes('over 14 chars')));
});

test('wave 3: OCEAN is picker 11, DINOSAUR is picker 12, ids, tiers, names and secrets match', () => {
  assert.deepEqual(cratesMod.CRATES.map((crate) => crate.id), ALL_CRATES);
  assert.deepEqual(cratesMod.CRATE_WAVE3_IDS, WAVE3);
  assert.equal(cratesMod.CRATES.length, 41);
  assert.equal(cratesMod.CRATES[10].id, 'ocean');
  assert.equal(cratesMod.CRATES[11].id, 'dinosaur');
  assert.equal(cratesMod.CRATES[12].id, 'pickleball');
  assert.deepEqual(cratesMod.CRATE_SECRET_IDS.ocean, 'ocean_kraken');
  assert.deepEqual(cratesMod.CRATE_SECRET_IDS.dinosaur, 'dino_trexking');
  assert.deepEqual(cratesMod.CRATE_SECRET_IDS.pickleball, 'pickleball_dinklegend');
  assert.equal(Object.keys(cratesMod.CRATE_SECRET_IDS).length, 24);

  for (const crate of WAVE3) {
    const rows = cratesMod.skinsInCrate(crate);
    assert.equal(rows.length, 10);
    assert.deepEqual(rows.map((row) => row.tier), EXPECTED_TIERS[crate], `${crate} tiers 3/2/2/2/1`);
    for (const row of rows) {
      assert.ok(row.id.startsWith(crate === 'ocean' ? 'ocean_' : 'dino_'), `${row.id} prefix`);
      assert.deepEqual([row.name, stringsMod.STRINGS.zh[`skin.${row.id}.name`]], EXPECTED_NAMES[row.id], `${row.id} names`);
      assert.equal(stringsMod.STRINGS.en[`skin.${row.id}.name`], row.name);
      assert.match(row.ink, /^#[0-9a-fA-F]{6}$/);
      assert.equal(row.palette.length, 4);
      for (const hex of row.palette) assert.match(hex, /^#[0-9a-fA-F]{6}$/);
    }
    assert.equal(new Set(rows.map((row) => row.form)).size, 10, `${crate} forms are unique`);
    const secret = rows.find((row) => row.tier === 'secret');
    assert.equal(secret.id, cratesMod.CRATE_SECRET_IDS[crate]);
    assert.ok(rows.every((row) => row.crate === crate));
  }
  assert.deepEqual(Object.keys(EXPECTED_NAMES).sort(), cratesMod.skinsInCrate('ocean').concat(cratesMod.skinsInCrate('dinosaur')).map((row) => row.id).sort());
});

test('wave 3: crate strings in EN and zh match the spec', () => {
  const { STRINGS } = stringsMod;
  assert.equal(STRINGS.en['crate.ocean.name'], 'OCEAN');
  assert.equal(STRINGS.en['crate.dinosaur.name'], 'DINOSAUR');
  assert.equal(STRINGS.en['crate.ocean.desc'], 'Sea friends. One secret.');
  assert.equal(STRINGS.en['crate.dinosaur.desc'], 'Dino friends. One king.');
  assert.equal(STRINGS.zh['crate.ocean.name'], '海洋宝箱');
  assert.equal(STRINGS.zh['crate.dinosaur.name'], '恐龙宝箱');
  assert.equal(STRINGS.zh['crate.ocean.desc'], '海洋朋友，藏着一个秘密。');
  assert.equal(STRINGS.zh['crate.dinosaur.desc'], '恐龙朋友，藏着一位国王。');
  assert.equal(cratesMod.getCrate('ocean').color, '#0E8FD8');
  assert.equal(cratesMod.getCrate('dinosaur').color, '#6E9B2F');
  assert.equal(cratesMod.getCrate('ocean').glow, '14,143,216');
  assert.equal(cratesMod.getCrate('dinosaur').glow, '110,155,47');
});

test('wave 3: costs 50/500 and odds are identical across all 41 crates', () => {
  assert.equal(lootMod.LOOT_COST, 50);
  assert.equal(lootMod.LOOT_TEN_COST, 500);
  assert.deepEqual(lootMod.LOOT_ODDS, { common: 499000, rare: 300000, epic: 150000, legendary: 50000, secret: 1000 });
  for (const crate of ALL_CRATES) {
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crate];
    assert.equal(catalogue.length, 10, `${crate} catalogue has 10 skins`);
    const sorted = catalogue.map((entry) => entry.tier).sort();
    if (WAVE4.includes(crate) || WAVE4B.includes(crate)) {
      assert.deepEqual(sorted, ['common', 'common', 'common', 'common', 'epic', 'rare', 'rare', 'uncommon', 'uncommon', 'uncommon']);
    } else if (['deep_sea', 'big_top', 'robot_lab', 'pirate_crew'].includes(crate)) {
      assert.deepEqual(sorted, ['common', 'common', 'common', 'common', 'common', 'epic', 'legendary', 'rare', 'rare', 'rare']);
    } else if (['frost', 'dino_park', 'bloom', 'ghosts'].includes(crate)) {
      assert.deepEqual(sorted, ['common', 'common', 'common', 'common', 'common', 'epic', 'epic', 'rare', 'rare', 'rare']);
    } else if (['volcano', 'arcade', 'desert', 'knight', 'jungle'].includes(crate)) {
      assert.deepEqual(sorted, ['common', 'common', 'common', 'common', 'common', 'epic', 'legendary', 'rare', 'rare', 'rare']);
    } else if (['clock_tower', 'dream', 'puzzle', 'night_market'].includes(crate)) {
      assert.deepEqual(sorted, ['common', 'common', 'common', 'common', 'common', 'epic', 'epic', 'rare', 'rare', 'rare']);
    } else if (crate === 'spellbook' || crate === 'fireworks') {
      assert.deepEqual(sorted, ['common', 'common', 'common', 'common', 'common', 'epic', 'rare', 'rare', 'rare', 'secret']);
    } else {
      assert.deepEqual(sorted, ['common', 'common', 'common', 'epic', 'epic', 'legendary', 'legendary', 'rare', 'rare', 'secret']);
    }
    for (const count of [1, 10]) {
      const result = lootMod.resolveLootOpen({ balance: 1000, owned: [], count, seed: 4242, catalogue });
      assert.equal(result.ok, true);
      assert.equal(result.spent, count === 1 ? 50 : 500, `${crate} ${count}x cost`);
    }
  }
});

test('wave 3: old saves get both crates at 0/10 with no free SPARKS and migration is idempotent', () => {
  for (const crate of WAVE3) {
    const storage = memoryStorage();
    globalThis.window = { localStorage: storage };
    const old = {
      ...saveMod.defaultSave(),
      sparks: 640,
      sparksAt: 100,
      owned: ['ship-starhopper', 'robot_core'],
      skin: 'robot_core',
      skinAt: 100,
      best: 3210,
      updatedAt: 100,
    };
    storage.setItem('neonDodge.save', JSON.stringify(old));
    const first = new saveMod.SaveStore();
    assert.equal(first.current.sparks, 640, 'no free SPARKS on load');
    assert.equal(first.current.best, 3210);
    assert.equal(first.current.skin, 'robot_core');
    const owned = skinsMod.crateSkins(crate).filter((skin) => first.current.owned.includes(skin.id));
    assert.equal(owned.length, 0, `${crate} starts at 0 / 10`);
    assert.equal(first.current.owned.includes(skinsMod.CRATE_SECRET_IDS[crate]), false, `${crate} secret not owned`);
    const afterFirst = storage.getItem('neonDodge.save');
    const second = new saveMod.SaveStore();
    assert.equal(second.current.sparks, 640);
    assert.equal(second.current.owned.includes(skinsMod.CRATE_SECRET_IDS[crate]), false);
    assert.equal(storage.getItem('neonDodge.save'), afterFirst, 'second load does not rewrite the save');
  }
});

test('wave 3: DEV ALLSKINS owns all 410 skins and 24 seals', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify({ ...saveMod.defaultSave(), sparks: 60, sparksAt: 100, updatedAt: 100 }));
  const result = cheatsMod.applyCheatCode('ALLSKINS');
  assert.equal(result.ok, true);
  assert.match(result.message, /410/);
  const store = new saveMod.SaveStore();
  assert.equal(store.current.owned.length, 410);
  assert.equal(store.current.owned.filter((id) => skinsMod.isSkinId(id)).length, 410);
  const secretIds = Object.values(skinsMod.CRATE_SECRET_IDS);
  assert.equal(secretIds.length, 24);
  for (const id of secretIds) assert.ok(store.current.owned.includes(id), `${id} owned by ALLSKINS`);
  assert.equal(store.current.sparks, 60, 'ALLSKINS does not add SPARKS');
  const info = cheatsMod.CHEAT_CODES.find((entry) => entry.code === 'ALLSKINS');
  assert.match(info.description, /410/);
});

test('wave 3: all 410 skins draw at 48 px and big sizes, normal and Reduce Motion, no images', () => {
  for (const skin of skinsMod.ALL_SKINS) {
    for (const radius of [12, 24, 64]) {
      for (const reducedMotion of [false, true]) {
        const ctx = mockContext();
        charsMod.drawCharacterArt(ctx, skin.character, 1.3, radius, { reducedMotion, runTime: 0.7 });
        assert.ok(ctx.ops.length > 20, `${skin.id} drew layered art at r=${radius}`);
        for (const op of ctx.ops) {
          for (let i = 1; i < op.length; i++) {
            if (typeof op[i] === 'number') assert.ok(Number.isFinite(op[i]), `${skin.id} finite geometry`);
          }
        }
      }
    }
  }
});

test('wave 3: art source has no shadowBlur, no additive composites, no image APIs or image files', async () => {
  const artSource = await readFile('src/game/charactersWave3.ts', 'utf8');
  const revealSource = await readFile('src/ui/crateWave3Reveal.ts', 'utf8');
  for (const [name, rawSource] of [['charactersWave3.ts', artSource], ['crateWave3Reveal.ts', revealSource]]) {
    const source = rawSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(/\bshadowBlur\b|\bshadowColor\b|\bshadowOffset/.test(source), false, `${name} has no shadow`);
    assert.equal(/globalCompositeOperation/.test(source), false, `${name} has no additive composite`);
    assert.equal(/\bnew\s+Image\b|drawImage\s*\(|createImageBitmap|\.src\s*=|fetch\s*\(/.test(source), false, `${name} has no image requests`);
    assert.equal(/\.(png|jpe?g|webp|gif|avif|svg)\b/i.test(source), false, `${name} references no image files`);
    assert.equal(/\b(lighter|screen|overlay)\b/.test(source), false, `${name} has no additive blend words`);
  }
  // Glow alphas written in the art are at 25% or less.
  for (const match of artSource.matchAll(/globalAlpha\s*=\s*([0-9.]+)/g)) {
    assert.ok(Number(match[1]) <= 0.25, `globalAlpha ${match[1]} must stay at 25% or less`);
  }
  // Only opaque body layers or soft alpha layers (<= 25%) are painted.
  for (const crate of WAVE3) {
    for (const tier of ['common', 'legendary', 'secret']) {
      const skin = skinsMod.crateSkins(crate).find((entry) => entry.character.tier === tier);
      for (const reducedMotion of [false, true]) {
        const ctx = mockContext();
        charsMod.drawCharacterArt(ctx, skin.character, 0.9, 56, { reducedMotion, runTime: 0.6 });
        const paints = ctx.ops.filter((op) => op[0] === 'fill' || op[0] === 'stroke');
        assert.ok(paints.length > 10);
        for (const paint of paints) {
          assert.ok(paint[1] === 1 || paint[1] <= 0.25, `${skin.id} paint alpha ${paint[1]} is opaque or <= 25%`);
          assert.equal(paint[2], 'source-over', `${skin.id} uses source-over only`);
        }
      }
    }
  }
});

test('wave 3: secrets have tile motion, run effects behind the body, and reduce to a still tile', () => {
  const secrets = skinsMod.crateSkins('ocean').concat(skinsMod.crateSkins('dinosaur')).filter((skin) => skin.character.tier === 'secret');
  assert.deepEqual(secrets.map((skin) => skin.id).sort(), ['dino_trexking', 'ocean_kraken']);
  for (const skin of secrets) {
    const a = mockContext();
    const b = mockContext();
    charsMod.drawCharacterArt(a, skin.character, 0.4, 40, { runTime: 0.35 });
    charsMod.drawCharacterArt(b, skin.character, 1.9, 40, { runTime: 1.05 });
    assert.notDeepEqual(a.ops, b.ops, `${skin.id} animates tile and run effects normal`);

    const stillA = mockContext();
    const stillB = mockContext();
    charsMod.drawCharacterArt(stillA, skin.character, 0.4, 40, { reducedMotion: true, runTime: 0.35 });
    charsMod.drawCharacterArt(stillB, skin.character, 1.9, 40, { reducedMotion: true, runTime: 1.05 });
    assert.deepEqual(stillA.ops, stillB.ops, `${skin.id} Reduce Motion is a still tile with no run effects`);
  }
  // Run effects exist normal (different runTime changes the drawing) and vanish under Reduce Motion.
  const kraken = skinsMod.getSkin('ocean_kraken');
  const noRun = mockContext();
  const withRun = mockContext();
  charsMod.drawCharacterArt(noRun, kraken.character, 0.4, 40, {});
  charsMod.drawCharacterArt(withRun, kraken.character, 0.4, 40, { runTime: 0.6 });
  assert.notDeepEqual(noRun.ops, withRun.ops, 'runTime drives run effects normal');
  const reducedNoRun = mockContext();
  const reducedWithRun = mockContext();
  charsMod.drawCharacterArt(reducedNoRun, kraken.character, 0.4, 40, { reducedMotion: true });
  charsMod.drawCharacterArt(reducedWithRun, kraken.character, 0.4, 40, { reducedMotion: true, runTime: 0.6 });
  assert.deepEqual(reducedNoRun.ops, reducedWithRun.ops, 'Reduce Motion draws no run effects');
});

test('wave 3: every Wave 3 skin animates over time normal and freezes under Reduce Motion', () => {
  for (const crate of WAVE3) {
    for (const skin of skinsMod.crateSkins(crate)) {
      for (const radius of [12, 28, 56]) {
        const a = mockContext();
        const b = mockContext();
        charsMod.drawCharacterArt(a, skin.character, 0.3, radius, { runTime: radius === 28 ? 0.2 : undefined });
        charsMod.drawCharacterArt(b, skin.character, 1.1, radius, { runTime: radius === 28 ? 0.8 : undefined });
        assert.notDeepEqual(a.ops, b.ops, `${skin.id} tile animates at r=${radius}`);
      }
      const stillA = mockContext();
      const stillB = mockContext();
      charsMod.drawCharacterArt(stillA, skin.character, 0.3, 28, { reducedMotion: true, runTime: 0.2 });
      charsMod.drawCharacterArt(stillB, skin.character, 1.1, 28, { reducedMotion: true, runTime: 0.8 });
      assert.deepEqual(stillA.ops, stillB.ops, `${skin.id} Reduce Motion freezes tile`);
    }
  }
});

test('wave 3: Secret reveal cues animate normal and stay static under Reduce Motion', () => {
  for (const skinId of ['ocean_kraken', 'dino_trexking']) {
    assert.equal(wave3Mod.isWave3SecretSkinId(skinId), true);
    assert.equal(wave3Mod.isWave3SecretSkinId('robot_core'), false);

    const a = mockContext();
    const b = mockContext();
    const c = mockContext();
    wave3Mod.drawWave3SecretReveal(a, skinId, 60, 0, false);
    wave3Mod.drawWave3SecretReveal(b, skinId, 60, 0.25, false);
    wave3Mod.drawWave3SecretReveal(c, skinId, 60, 0.7, false);
    assert.notDeepEqual(a.ops, b.ops, `${skinId} reveal animates`);
    assert.notDeepEqual(b.ops, c.ops, `${skinId} reveal keeps animating`);
    const scaleAtStart = a.ops.find((op) => op[0] === 'scale');
    assert.ok(scaleAtStart && Math.abs(scaleAtStart[1] - 0.92) < 1e-6, `${skinId} tile starts at 0.92 scale`);
    const full = mockContext();
    wave3Mod.drawWave3SecretReveal(full, skinId, 60, 0.5, false);
    const scaleAtHalf = full.ops.find((op) => op[0] === 'scale');
    assert.ok(scaleAtHalf && Math.abs(scaleAtHalf[1] - 1) < 1e-6, `${skinId} tile reaches 1.0 scale`);

    const stillA = mockContext();
    const stillB = mockContext();
    wave3Mod.drawWave3SecretReveal(stillA, skinId, 60, 0, true);
    wave3Mod.drawWave3SecretReveal(stillB, skinId, 60, 1.4, true);
    assert.deepEqual(stillA.ops, stillB.ops, `${skinId} Reduce Motion reveal is static`);

    for (const ctx of [a, b, c, full, stillA]) {
      const paints = ctx.ops.filter((op) => op[0] === 'fill' || op[0] === 'stroke');
      assert.ok(paints.length > 10);
      for (const paint of paints) {
        assert.ok(paint[1] === 1 || paint[1] <= 0.25, `${skinId} reveal alpha ${paint[1]} <= 25% or opaque`);
        assert.equal(paint[2], 'source-over', `${skinId} reveal uses source-over only`);
      }
      assert.equal(ctx.ops.filter((op) => op[0] === 'globalCompositeOperation').length, 0, `${skinId} reveal has 0 additive draws`);
    }
  }
});
