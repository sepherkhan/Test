import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let cratesMod;
let skinsMod;
let charsMod;
let lootMod;
let saveMod;
let stringsMod;
let cuesMod;
let engineMod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-wave2-'));
  for (const [name, entry] of [
    ['crates', 'src/game/crates.ts'],
    ['skins', 'src/game/skins.ts'],
    ['chars', 'src/game/characters.ts'],
    ['loot', 'src/game/loot.ts'],
    ['save', 'src/game/save.ts'],
    ['strings', 'src/game/strings.ts'],
    ['cues', 'src/game/cues.ts'],
    ['engine', 'src/game/engine.ts'],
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
    else if (name === 'loot') lootMod = mod;
    else if (name === 'save') saveMod = mod;
    else if (name === 'strings') stringsMod = mod;
    else if (name === 'cues') cuesMod = mod;
    else engineMod = mod;
  }
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function mockContext() {
  const ops = [];
  const gradient = () => ({ addColorStop: () => {} });
  const ctx = {
    ops,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    lineCap: 'round',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save: () => ops.push(['save']),
    restore: () => ops.push(['restore']),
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
    fill: () => ops.push(['fill']),
    stroke: () => ops.push(['stroke']),
    fillRect: (x, y, w, h) => ops.push(['fillRect', x, y, w, h]),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern: () => null,
    setLineDash: () => {},
    clip: () => {},
    drawImage: () => {},
    setTransform: () => {},
    resetTransform: () => {},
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

const WAVE2 = ['sports', 'food', 'music', 'fantasy', 'robot'];
const WAVE3 = ['ocean', 'dinosaur'];
const PICKLEBALL = ['pickleball'];
const WAVE4 = ['garden', 'weather', 'toybox', 'school'];
const WAVE4B = ['camping', 'cinema', 'ninja', 'clinic', 'detective'];
const WAVE5 = ['deep_sea', 'big_top', 'robot_lab', 'pirate_crew', 'frost', 'dino_park', 'bloom', 'ghosts', 'spellbook'];
const WAVE6 = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
const ALL_CRATES = ['spaceship', 'animal', 'alien', 'car', 'christmas', ...WAVE2, ...WAVE3, ...PICKLEBALL, ...WAVE4, ...WAVE4B, ...WAVE5, ...WAVE6];
const WAVE2_PREFIX = { sports: 'sport_', food: 'food_', music: 'music_', fantasy: 'fantasy_', robot: 'robot_' };

test('wave 2: 5 new crates after the live 5, 10 skins each, exact tier shape and ids', () => {
  assert.deepEqual(cratesMod.CRATES.map((crate) => crate.id), ALL_CRATES);
  assert.deepEqual(cratesMod.CRATE_WAVE2_IDS, WAVE2);
  for (const crate of ALL_CRATES) {
    const rows = cratesMod.skinsInCrate(crate);
    assert.equal(rows.length, 10, `${crate} has 10 skins`);
    const counts = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
    for (const row of rows) counts[row.tier]++;
    if (WAVE4.includes(crate) || WAVE4B.includes(crate)) {
      assert.deepEqual(counts, { common: 4, uncommon: 3, rare: 2, epic: 1, legendary: 0, secret: 0 }, `${crate} tier shape`);
      assert.equal(rows.find((row) => row.id === cratesMod.CRATE_SECRET_IDS[crate]).tier, 'epic');
    } else if (['deep_sea', 'big_top', 'robot_lab', 'pirate_crew'].includes(crate)) {
      assert.deepEqual(counts, { common: 5, uncommon: 0, rare: 3, epic: 1, legendary: 1, secret: 0 }, `${crate} tier shape`);
    } else if (['frost', 'dino_park', 'bloom', 'ghosts'].includes(crate)) {
      assert.deepEqual(counts, { common: 5, uncommon: 0, rare: 3, epic: 2, legendary: 0, secret: 0 }, `${crate} tier shape`);
    } else if (WAVE6.includes(crate)) {
      if (['volcano', 'arcade', 'desert', 'knight', 'jungle'].includes(crate)) {
        assert.deepEqual(counts, { common: 5, uncommon: 0, rare: 3, epic: 1, legendary: 1, secret: 0 }, `${crate} tier shape`);
      } else if (crate === 'fireworks') {
        assert.deepEqual(counts, { common: 5, uncommon: 0, rare: 3, epic: 1, legendary: 0, secret: 1 }, `${crate} tier shape`);
        assert.equal(rows.find((row) => row.tier === 'secret').id, cratesMod.CRATE_SECRET_IDS[crate]);
      } else {
        assert.deepEqual(counts, { common: 5, uncommon: 0, rare: 3, epic: 2, legendary: 0, secret: 0 }, `${crate} tier shape`);
      }
    } else if (crate === 'spellbook') {
      assert.deepEqual(counts, { common: 5, uncommon: 0, rare: 3, epic: 1, legendary: 0, secret: 1 }, `${crate} tier shape`);
      assert.equal(rows.find((row) => row.tier === 'secret').id, cratesMod.CRATE_SECRET_IDS[crate]);
    } else {
      assert.deepEqual(counts, { common: 3, uncommon: 0, rare: 2, epic: 2, legendary: 2, secret: 1 }, `${crate} tier shape`);
      assert.equal(rows.find((row) => row.tier === 'secret').id, cratesMod.CRATE_SECRET_IDS[crate]);
    }
    assert.equal(rows.filter((row) => row.name.length > 14).length, 0, `${crate} names fit 14 chars`);
  }
  for (const crate of WAVE2) {
    const rows = cratesMod.skinsInCrate(crate);
    for (const row of rows) assert.ok(row.id.startsWith(WAVE2_PREFIX[crate]), `${row.id} has ${crate} prefix`);
    const def = cratesMod.getCrate(crate);
    assert.ok(def.desc.length > 0 && def.ink.startsWith('#') && def.border.startsWith('#'));
  }
  const ids = skinsMod.ALL_SKINS.map((skin) => skin.id);
  assert.equal(new Set(ids).size, 410, '410 unique skin ids');
  const names = skinsMod.ALL_SKINS.map((skin) => skin.name);
  assert.equal(new Set(names).size, 410, 'no duplicate skin name across crates');
  assert.equal(names.filter((name) => name.length > 14).length, 0, 'no EN skin name over 14 chars');
  assert.equal(skinsMod.COLLECTION_SKINS.length, 410);
  assert.equal(skinsMod.SKINS.length, 410);
});

test('wave 2: strings exist in EN and zh for every skin and crate; EN names match skins', () => {
  const { STRINGS } = stringsMod;
  assert.ok(STRINGS.en && STRINGS.zh);
  for (const skin of skinsMod.ALL_SKINS) {
    const key = `skin.${skin.id}.name`;
    assert.ok(STRINGS.en[key], `missing ${key} en`);
    assert.ok(STRINGS.zh[key], `missing ${key} zh`);
    assert.equal(STRINGS.en[key], skin.name, `${key} matches row name`);
    assert.ok(STRINGS.zh[key].length > 0);
  }
  for (const crate of cratesMod.CRATES) {
    for (const suffix of ['name', 'desc']) {
      const key = `crate.${crate.id}.${suffix}`;
      assert.ok(STRINGS.en[key], `missing ${key} en`);
      assert.ok(STRINGS.zh[key], `missing ${key} zh`);
      assert.ok(STRINGS.zh[key].length > 0);
    }
    assert.equal(STRINGS.en[`crate.${crate.id}.desc`], crate.desc);
  }
  assert.equal(skinsMod.getSkin('sport_kick').name, 'Kick Kid');
  assert.equal(skinsMod.getSkin('sport_champ').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('food_goldchef').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('music_gold').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('fantasy_fairyqueen').character.tier, 'secret');
  assert.equal(skinsMod.getSkin('robot_core').character.tier, 'secret');
  assert.equal(STRINGS.zh['crate.sports.name'], '运动宝箱');
  assert.equal(STRINGS.zh['crate.food.name'], '美食宝箱');
  assert.equal(STRINGS.zh['crate.music.name'], '音乐宝箱');
  assert.equal(STRINGS.zh['crate.fantasy.name'], '奇幻宝箱');
  assert.equal(STRINGS.zh['crate.robot.name'], '机器人宝箱');
  assert.equal(STRINGS.zh['skin.sport_kick.name'], '小踢球');
  assert.equal(STRINGS.zh['skin.food_goldchef.name'], '黄金主厨');
  assert.equal(STRINGS.zh['skin.robot_core.name'], '终极核心');
});

test('wave 2: all 410 skins draw at 48 px and big size, normal and Reduce Motion', () => {
  for (const skin of skinsMod.ALL_SKINS) {
    for (const radius of [12, 24, 64]) {
      for (const reducedMotion of [false, true]) {
        const ctx = mockContext();
        charsMod.drawCharacterArt(ctx, skin.character, 1.3, radius, { reducedMotion });
        assert.ok(ctx.ops.length > 20, `${skin.id} drew layered art at r=${radius}`);
        for (const op of ctx.ops) {
          for (let i = 1; i < op.length; i++) assert.ok(Number.isFinite(op[i]), `${skin.id} finite geometry`);
        }
      }
    }
  }
});

test('wave 2: odds/costs unchanged and identical across all 41 crates; one 500 charge per 10x', () => {
  assert.equal(lootMod.LOOT_COST, 50);
  assert.equal(lootMod.LOOT_TEN_COST, 500);
  assert.deepEqual(lootMod.LOOT_ODDS, { common: 499000, rare: 300000, epic: 150000, legendary: 50000, secret: 1000 });
  for (const crate of ALL_CRATES) {
    assert.equal(skinsMod.CRATE_LOOT_CATALOGUES[crate].length, 10);
    const result = lootMod.resolveLootOpen({
      balance: 1000,
      owned: [],
      count: 10,
      seed: 12345,
      catalogue: skinsMod.CRATE_LOOT_CATALOGUES[crate],
    });
    assert.equal(result.ok, true);
    assert.equal(result.spent, 500);
    assert.equal(result.results.length, 10);
    assert.ok(result.results.every((entry) => skinsMod.crateSkins(crate).some((skin) => skin.id === entry.skinId)));
  }
});

test('wave 2: opening a new crate isolates drops and progress; ALLSKINS covers 410 skins and 24 seals', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify({ ...saveMod.defaultSave(), sparks: 1200, sparksAt: 100, updatedAt: 100 }));
  const store = new saveMod.SaveStore();
  const result = store.openCrateBox('sports', 10, 42);
  assert.equal(result.ok, true);
  // 10 paid opens also unlock wave-3 Five Boxes (+20 SPARKS) on the same save.
  assert.equal(result.balanceAfter, 700 + result.refund + 20);
  assert.equal(result.badgeSparks, 20);
  assert.ok(result.newly.includes('ach_crate5'));
  assert.equal(store.current.sparks, result.balanceAfter);
  for (const skin of skinsMod.crateSkins('sports')) {
    if (store.current.owned.includes(skin.id)) assert.ok(['sports'].includes(skin.crate));
  }
  for (const other of ['spaceship', 'animal', 'alien', 'car', 'christmas', 'food', 'music', 'fantasy', 'robot', ...WAVE3, ...PICKLEBALL, ...WAVE4, ...WAVE4B, ...WAVE5, ...WAVE6]) {
    const owned = skinsMod.crateSkins(other).filter((skin) => skin.id !== skinsMod.STARTER_SKIN_ID && store.current.owned.includes(skin.id));
    assert.equal(owned.length, 0, `${other} crate untouched`);
  }
  assert.equal(skinsMod.ALL_SKINS.length, 410);
  assert.equal(Object.keys(skinsMod.CRATE_SECRET_IDS).length, 24);
  const secretIds = Object.values(skinsMod.CRATE_SECRET_IDS);
  for (const id of secretIds) assert.ok(skinsMod.ALL_SKINS.some((skin) => skin.id === id), `${id} in ALL_SKINS`);
});

test('wave 2: old save migration gives new crates 0 / 10 with no free SPARKS/skins and is idempotent', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const old = {
    ...saveMod.defaultSave(),
    sparks: 640,
    sparksAt: 100,
    owned: ['ship-starhopper', 'alien-xeno-queen'],
    skin: 'alien-xeno-queen',
    skinAt: 100,
    best: 3210,
    daily: ['2026-12-14'],
    sound: false,
    volume: 70,
    ballSpeed: 130,
    music: false,
    updatedAt: 100,
  };
  storage.setItem('neonDodge.save', JSON.stringify(old));
  const first = new saveMod.SaveStore();
  assert.equal(first.current.sparks, 640);
  assert.equal(first.current.best, 3210);
  assert.equal(first.current.sound, false);
  assert.equal(first.current.music, false);
  assert.equal(first.current.volume, 70);
  assert.equal(first.current.ballSpeed, 130);
  assert.equal(first.current.skin, 'alien-xeno-queen');
  assert.deepEqual(first.current.daily, ['2026-12-14']);
  assert.deepEqual(first.current.owned.slice().sort(), ['alien-xeno-queen', 'ship-starhopper']);
  for (const crate of [...WAVE2, ...WAVE3, ...PICKLEBALL, ...WAVE4, ...WAVE4B, ...WAVE5, ...WAVE6]) {
    const owned = skinsMod.crateSkins(crate).filter((skin) => first.current.owned.includes(skin.id));
    assert.equal(owned.length, 0, `${crate} starts at 0 / 10`);
    const sealId = skinsMod.CRATE_SECRET_IDS[crate];
    assert.equal(sealId ? first.current.owned.includes(sealId) : false, false, `${crate} seal not owned`);
  }
  const afterFirst = storage.getItem('neonDodge.save');
  const second = new saveMod.SaveStore();
  assert.equal(second.current.sparks, 640);
  assert.deepEqual(second.current.owned.slice().sort(), ['alien-xeno-queen', 'ship-starhopper']);
  assert.equal(storage.getItem('neonDodge.save'), afterFirst, 'second load does not rewrite/migrate again');
});

test('wave 2: SECRET timings and calm cue names exist', () => {
  assert.deepEqual({ ...lootMod.SECRET_REVEAL_TIMING }, {
    singleMs: 5100,
    tenMs: 5400,
    reduceSingleMs: 1350,
    reduceTenMs: 1550,
  });
  for (const cue of [
    'secret_tell',
    'secret_hush',
    'secret_land',
    'secret_reveal',
    'secret_badge',
    'secret_idle_loop',
    'secret_close',
    'secret_skip',
    'secret_tile_sparkle',
  ]) {
    assert.ok(cuesMod.NEW_CUES.includes(cue), `${cue} registered`);
    assert.ok(cuesMod.CUE_TONES[cue]?.length > 0, `${cue} has tones`);
  }
});

test('wave 2: AEGIS shield absorbs one laser contact once; drag-follow scales with speed slider', () => {
  let smashes = 0;
  const engine = new engineMod.GameEngine({ onEvent: (event) => { if (event.type === 'smash') smashes++; } });
  engine.reset({ width: 1000, height: 1000, bottomOffset: 150 });
  engine.player.x = 500;
  engine.shieldTime = 30;
  const laser = engine.mechs.spawnLS('left', { warn: 0.01, sweep: 5 });
  laser.state = 'sweep';
  laser.x = 500;
  for (let i = 0; i < 12; i++) engine.collide();
  assert.equal(engine.smashes, 1, 'one shield smash for one hazard contact');
  assert.equal(smashes, 1, 'one smash sound event');
  assert.equal(engine.player.alive, true);

  const run = (speedScale) => {
    const e = new engineMod.GameEngine({ reducedMotion: true });
    e.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    e.player.x = 500;
    for (let i = 0; i < 12; i++) {
      e.update(1 / 60, { axis: 0, dragTargetX: 800, snap: false, speedScale });
    }
    return e.player.x;
  };
  const slow = run(0.5);
  const normal = run(1);
  const fast = run(1.5);
  assert.ok(slow > 500 && slow < normal, `50% drag follow slower: ${slow} < ${normal}`);
  assert.ok(fast > normal, `150% drag follow faster: ${fast} > ${normal}`);
});
