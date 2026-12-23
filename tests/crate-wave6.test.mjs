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
let lootMod;
let saveMod;
let stringsMod;
let gateMod;
let cheatsMod;
let retentionMod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-wave6-'));
  for (const [name, entry] of [
    ['crates', 'src/game/crates.ts'],
    ['skins', 'src/game/skins.ts'],
    ['chars', 'src/game/characters.ts'],
    ['loot', 'src/game/loot.ts'],
    ['save', 'src/game/save.ts'],
    ['strings', 'src/game/strings.ts'],
    ['gate', 'src/game/cratesWave6Gate.ts'],
    ['cheats', 'src/cheats.ts'],
    ['retention', 'src/game/retention.ts'],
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
    else if (name === 'gate') gateMod = mod;
    else if (name === 'cheats') cheatsMod = mod;
    else retentionMod = mod;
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

const WAVE6 = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
const LIVE12 = ['spaceship', 'animal', 'alien', 'car', 'christmas', 'sports', 'food', 'music', 'fantasy', 'robot', 'ocean', 'dinosaur'];
const PICKLEBALL = ['pickleball'];
const WAVE4 = ['garden', 'weather', 'toybox', 'school'];
const WAVE4B = ['camping', 'cinema', 'ninja', 'clinic', 'detective'];
const WAVE5 = ['deep_sea', 'big_top', 'robot_lab', 'pirate_crew', 'frost', 'dino_park', 'bloom', 'ghosts', 'spellbook'];
const ALL_CRATES = [...LIVE12, ...PICKLEBALL, ...WAVE4, ...WAVE4B, ...WAVE5, ...WAVE6];

const EXPECTED_COLORS = {
  volcano: '#FFA726',
  arcade: '#FF2ED9',
  desert: '#FFD166',
  knight: '#7F9CFF',
  jungle: '#00A86B',
  clock_tower: '#FFB86B',
  dream: '#C4A6FF',
  puzzle: '#2EE6D6',
  night_market: '#FF8A3D',
  fireworks: '#C45CFF',
};
const EXPECTED_ZH = {
  volcano: '火山宝箱',
  arcade: '街机厅宝箱',
  desert: '沙漠宝箱',
  knight: '骑士宝箱',
  jungle: '丛林宝箱',
  clock_tower: '钟楼宝箱',
  dream: '梦境宝箱',
  puzzle: '拼图宝箱',
  night_market: '夜市宝箱',
  fireworks: '烟花宝箱',
};
const LEGENDARY = ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'];
const EPIC = ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'];
const SECRET = ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'secret'];
const EXPECTED_SHAPES = {
  volcano: LEGENDARY,
  arcade: LEGENDARY,
  desert: LEGENDARY,
  knight: LEGENDARY,
  jungle: LEGENDARY,
  clock_tower: EPIC,
  dream: EPIC,
  puzzle: EPIC,
  night_market: EPIC,
  fireworks: SECRET,
};

const EXPECTED_NAMES = {
  volcano_magma_lamp: ['Magma Lamp', '熔岩灯'],
  volcano_ash_puff: ['Ash Puff', '灰烟'],
  volcano_steam_vent: ['Steam Vent', '蒸汽口'],
  volcano_fire_gem: ['Fire Gem', '火焰石'],
  volcano_rock_heap: ['Rock Heap', '石堆'],
  volcano_lava_flow: ['Lava Flow', '熔岩流'],
  volcano_ember_spark: ['Ember Spark', '火花'],
  volcano_black_glass: ['Black Glass', '黑曜石'],
  volcano_caldera_king: ['Caldera King', '火山王'],
  volcano_magma_titan: ['Magma Titan', '熔岩巨像'],
  arcade_pixel_heart: ['Pixel Heart', '像素心'],
  arcade_coin_slot: ['Coin Slot', '投币口'],
  arcade_joystick: ['Joystick', '摇杆'],
  arcade_high_score: ['High Score', '高分榜'],
  arcade_claw_prize: ['Claw Prize', '抓娃娃'],
  arcade_neon_token: ['Neon Token', '霓虹币'],
  arcade_pixel_cat: ['Pixel Cat', '像素猫'],
  arcade_boss_sprite: ['Boss Sprite', '像素怪'],
  arcade_game_champ: ['Game Champ', '游戏冠军'],
  arcade_neon_sprinter: ['Neon Sprinter', '霓虹飞人'],
  desert_sand_castle: ['Sand Castle', '沙堡'],
  desert_cactus_pal: ['Cactus Pal', '仙人掌'],
  desert_camel_hump: ['Camel Hump', '驼峰'],
  desert_sun_visor: ['Sun Visor', '遮阳帽'],
  desert_dune_wave: ['Dune Wave', '沙丘'],
  desert_scarab_shell: ['Scarab Shell', '圣甲虫'],
  desert_oasis_palm: ['Oasis Palm', '绿洲树'],
  desert_mirage_gate: ['Mirage Gate', '幻影门'],
  desert_pharaoh_mask: ['Pharaoh Mask', '法老面具'],
  desert_sun_serpent: ['Sun Serpent', '太阳蛇'],
  knight_tin_shield: ['Tin Shield', '铁盾'],
  knight_plume_helm: ['Plume Helm', '羽饰盔'],
  knight_metal_glove: ['Metal Glove', '铁手套'],
  knight_cross_visor: ['Cross Visor', '十字面甲'],
  knight_short_sword: ['Short Sword', '短剑'],
  knight_pony_helm: ['Pony Helm', '小马盔'],
  knight_herald_flag: ['Herald Flag', '传令旗'],
  knight_tower_shield: ['Tower Shield', '塔盾'],
  knight_royal_guard: ['Royal Guard', '皇家卫兵'],
  knight_gilded_dragon: ['Gilded Dragon', '金龙'],
  jungle_leaf_crown: ['Leaf Crown', '树叶冠'],
  jungle_monkey_tail: ['Monkey Tail', '猴尾'],
  jungle_big_leaf: ['Big Leaf', '大叶子'],
  jungle_tree_frog: ['Tree Frog', '树蛙'],
  jungle_vine_swing: ['Vine Swing', '藤秋千'],
  jungle_river_boat: ['River Boat', '小木船'],
  jungle_tiger_stripe: ['Tiger Stripe', '虎纹'],
  jungle_toucan_beak: ['Toucan Beak', '巨嘴鸟'],
  jungle_leaf_idol: ['Leaf Idol', '丛林神像'],
  jungle_golden_jaguar: ['Golden Jaguar', '金美洲豹'],
  clock_tower_gear_tick: ['Gear Tick', '齿轮'],
  clock_tower_bell_clapper: ['Bell Clapper', '钟锤'],
  clock_tower_hour_hand: ['Hour Hand', '时针'],
  clock_tower_pendulum: ['Pendulum', '钟摆'],
  clock_tower_cuckoo_bird: ['Cuckoo Bird', '布谷鸟'],
  clock_tower_roof_spire: ['Roof Spire', '塔尖'],
  clock_tower_cog_stack: ['Cog Stack', '齿轮组'],
  clock_tower_sand_timer: ['Sand Timer', '沙漏'],
  clock_tower_clock_keeper: ['Clock Keeper', '守钟人'],
  clock_tower_midnight_chime: ['Midnight Chime', '午夜钟声'],
  dream_pillow_puff: ['Pillow Puff', '枕头'],
  dream_night_cap: ['Night Cap', '睡帽'],
  dream_sleepy_moon: ['Sleepy Moon', '月亮脸'],
  dream_cloud_bed: ['Cloud Bed', '云朵床'],
  dream_star_door: ['Star Door', '星门'],
  dream_catcher_hoop: ['Catcher Hoop', '捕梦网'],
  dream_counting_sheep: ['Counting Sheep', '梦境羊'],
  dream_twinkle_trail: ['Twinkle Trail', '星迹'],
  dream_lullaby_bird: ['Lullaby Bird', '摇篮鸟'],
  dream_moon_rider: ['Moon Rider', '月亮骑手'],
  puzzle_odd_piece: ['Odd Piece', '拼图块'],
  puzzle_square_pair: ['Square Pair', '方块对'],
  puzzle_dot_grid: ['Dot Grid', '点阵'],
  puzzle_maze_ball: ['Maze Ball', '迷宫球'],
  puzzle_match_pair: ['Match Pair', '配对牌'],
  puzzle_cube_fold: ['Cube Fold', '折纸块'],
  puzzle_hidden_piece: ['Hidden Piece', '隐藏块'],
  puzzle_tangram_cat: ['Tangram Cat', '七巧猫'],
  puzzle_grid_master: ['Grid Master', '拼图大师'],
  puzzle_logic_core: ['Logic Core', '逻辑核心'],
  night_market_lantern_row: ['Lantern Row', '灯笼串'],
  night_market_skewer_stick: ['Skewer Stick', '烤串'],
  night_market_steamed_bun: ['Steamed Bun', '小笼包'],
  night_market_bubble_tea: ['Bubble Tea', '奶茶'],
  night_market_fish_ball: ['Fish Ball', '鱼丸'],
  night_market_folding_fan: ['Folding Fan', '折扇'],
  night_market_dragon_kite: ['Dragon Kite', '龙风筝'],
  night_market_sugar_dragon: ['Sugar Dragon', '糖龙'],
  night_market_stall_keeper: ['Stall Keeper', '摊主'],
  night_market_neon_lion: ['Neon Lion', '霓虹狮'],
  fireworks_sparkler: ['Sparkler', '仙女棒'],
  fireworks_rocket_pop: ['Rocket Pop', '小火箭'],
  fireworks_fuse_coil: ['Fuse Coil', '引线'],
  fireworks_paper_tube: ['Paper Tube', '纸筒'],
  fireworks_peony_burst: ['Peony Burst', '烟花球'],
  fireworks_ring_burst: ['Ring Burst', '光环爆'],
  fireworks_willow_fall: ['Willow Fall', '垂柳'],
  fireworks_double_bloom: ['Double Bloom', '双花'],
  fireworks_finale_sky: ['Finale Sky', '压轴烟花'],
  fireworks_eclipse_comet: ['Eclipse Comet', '月蚀彗星'],
};

test('wave 6: live duplicate-name gate passes 310 live vs 100 new and catches all collisions', () => {
  const rows = cratesMod.CRATE_SKIN_ROWS;
  const toGate = (row) => ({ id: row.id, name: row.name, zhName: stringsMod.STRINGS.zh[`skin.${row.id}.name`] });
  const live = rows.filter((row) => !WAVE6.includes(row.crate)).map(toGate);
  const added = rows.filter((row) => WAVE6.includes(row.crate)).map(toGate);
  assert.equal(live.length, 310);
  assert.equal(added.length, 100);
  const report = gateMod.checkCrateWave6Names(live, added);
  assert.equal(report.ok, true, report.violations.join('\n'));
  assert.equal(report.checkedLive, 310);
  assert.equal(report.checkedNew, 100);
  for (const row of added) {
    assert.ok(Array.from(row.name).length <= 14, `${row.id} EN name fits 14 chars`);
    assert.ok(Array.from(row.zhName).length <= 6, `${row.id} ZH name fits 6 chars`);
  }
  // Normalization rules.
  assert.equal(gateMod.normalizeEnName('  Magma   Lamp \t'), 'magma lamp');
  assert.equal(gateMod.normalizeZhName(' 熔 岩，灯！ '), '熔岩灯');
  // Live EN, live ZH, live ID, repeated ID, repeat in added set and over-length must fail.
  const clone = { ...added[0], id: 'volcano_testclone', name: live[0].name, zhName: '新名字' };
  const zhClone = { ...added[1], id: 'volcano_testzh', name: 'Fresh New Name', zhName: live[0].zhName };
  const idClone = { ...added[2], id: live[0].id, name: 'Fresh Other', zhName: '另一个名字' };
  const bad = gateMod.checkCrateWave6Names(live, [...added, clone, zhClone, idClone]);
  assert.equal(bad.ok, false);
  assert.ok(bad.violations.some((v) => v.includes('EN collision with live')));
  assert.ok(bad.violations.some((v) => v.includes('ZH collision with live')));
  assert.ok(bad.violations.some((v) => v.includes('ID collision with live')));
  const dupEn = gateMod.checkCrateWave6Names(live, [...added, { id: 'volcano_dup', name: '  magma   lamp ', zhName: '重复测试' }]);
  assert.equal(dupEn.ok, false);
  assert.ok(dupEn.violations.some((v) => v.includes('EN repeat in added set')));
  const dupZh = gateMod.checkCrateWave6Names(live, [...added, { id: 'volcano_dupzh', name: 'Another Fresh', zhName: ' 熔岩灯 ' }]);
  assert.equal(dupZh.ok, false);
  assert.ok(dupZh.violations.some((v) => v.includes('ZH repeat in added set')));
  const repeatId = gateMod.checkCrateWave6Names(live, [...added, { ...added[0], name: 'Other Name', zhName: '其它名字' }]);
  assert.equal(repeatId.ok, false);
  assert.ok(repeatId.violations.some((v) => v.includes('ID repeat in added set')));
  const tooLong = gateMod.checkCrateWave6Names(live, [...added, { id: 'volcano_long', name: 'This Name Is Far Too Long', zhName: '太长的名字超过了六个字' }]);
  assert.equal(tooLong.ok, false);
  assert.ok(tooLong.violations.some((v) => v.includes('over 14 chars')));
  assert.ok(tooLong.violations.some((v) => v.includes('over 6 chars')));
});

test('wave 6: crate order, colours, names, shapes, ids and the single FIREWORKS secret match the spec', () => {
  assert.deepEqual(cratesMod.CRATES.map((crate) => crate.id), ALL_CRATES);
  assert.deepEqual(cratesMod.CRATE_WAVE6_IDS, WAVE6);
  assert.equal(cratesMod.CRATES.length, 41);
  assert.equal(cratesMod.CRATE_IDS.length, 41);
  assert.equal(cratesMod.getCrate('fireworks').color, '#C45CFF');
  assert.equal(Object.keys(cratesMod.CRATE_SECRET_IDS).length, 24);
  assert.equal(cratesMod.CRATE_SECRET_IDS.fireworks, 'fireworks_eclipse_comet');
  for (const crateId of WAVE6) {
    const crate = cratesMod.getCrate(crateId);
    assert.ok(crate, `${crateId} exists`);
    assert.equal(crate.color, EXPECTED_COLORS[crateId], `${crateId} colour`);
    const rgb = crate.color.slice(1).match(/../g).map((hex) => parseInt(hex, 16)).join(',');
    assert.equal(crate.glow, rgb, `${crateId} glow matches colour`);
    assert.equal(stringsMod.STRINGS.en[`crate.${crateId}.name`], crate.name);
    assert.equal(crate.name, crateId === 'clock_tower' ? 'CLOCK TOWER' : crateId === 'night_market' ? 'NIGHT MARKET' : crateId.toUpperCase());
    assert.equal(stringsMod.STRINGS.zh[`crate.${crateId}.name`], EXPECTED_ZH[crateId]);
    assert.ok(Array.from(crate.name).length <= 14);
    assert.ok(Array.from(EXPECTED_ZH[crateId]).length <= 6);
    assert.ok(Array.from(stringsMod.STRINGS.en[`crate.${crateId}.desc`]).length <= 24);
    assert.ok(Array.from(stringsMod.STRINGS.zh[`crate.${crateId}.desc`]).length <= 24);
    assert.equal(stringsMod.STRINGS.en[`crate.${crateId}.desc`], crate.desc);
    assert.ok(stringsMod.STRINGS.zh[`crate.${crateId}.desc`].length > 0);
    const rows = cratesMod.skinsInCrate(crateId);
    assert.equal(rows.length, 10, `${crateId} has 10 skins`);
    assert.deepEqual(rows.map((row) => row.tier), EXPECTED_SHAPES[crateId], `${crateId} tier shape`);
    assert.equal(new Set(rows.map((row) => row.form)).size, 10, `${crateId} forms are unique`);
    for (const row of rows) {
      assert.equal(row.crate, crateId);
      assert.equal(row.id, `${crateId}_${row.name.toLowerCase().replace(/\s+/g, '_')}`);
      assert.ok(row.id.length > 0);
      assert.equal(stringsMod.STRINGS.en[`skin.${row.id}.name`], row.name);
      assert.deepEqual([row.name, stringsMod.STRINGS.zh[`skin.${row.id}.name`]], EXPECTED_NAMES[row.id], `${row.id} names`);
      assert.ok(Array.from(row.name).length <= 14, `${row.id} EN fits 14`);
      assert.ok(Array.from(stringsMod.STRINGS.zh[`skin.${row.id}.name`]).length <= 6, `${row.id} ZH fits 6`);
      assert.equal(row.palette.length, 4);
      for (const hex of [...row.palette, row.ink]) assert.match(hex, /^#[0-9a-fA-F]{6}$/);
      assert.ok(Array.isArray(row.effects) && row.effects.length > 0);
    }
    if (crateId === 'fireworks') {
      const secret = rows.find((row) => row.tier === 'secret');
      assert.ok(secret);
      assert.equal(secret.id, 'fireworks_eclipse_comet');
      assert.equal(secret.name, 'Eclipse Comet');
      assert.equal(stringsMod.STRINGS.zh['skin.fireworks_eclipse_comet.name'], '月蚀彗星');
      assert.equal(cratesMod.CRATE_SECRET_IDS[crateId], secret.id);
    } else {
      assert.equal(cratesMod.CRATE_SECRET_IDS[crateId], undefined, `${crateId} has no secret`);
      assert.equal(rows.some((row) => row.tier === 'secret'), false);
    }
  }
  assert.deepEqual(
    Object.keys(EXPECTED_NAMES).sort(),
    cratesMod.CRATE_SKIN_ROWS.filter((row) => WAVE6.includes(row.crate)).map((row) => row.id).sort(),
  );
  const wave6Rows = cratesMod.CRATE_SKIN_ROWS.filter((row) => WAVE6.includes(row.crate));
  const totals = { common: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
  for (const row of wave6Rows) totals[row.tier]++;
  assert.deepEqual(totals, { common: 50, rare: 30, epic: 14, legendary: 5, secret: 1 });
  assert.equal(skinsMod.ALL_SKINS.length, 410);
  assert.equal(skinsMod.CRATE_SKINS.length, 410);
  assert.equal(Object.keys(skinsMod.CRATE_LOOT_CATALOGUES).length, 41);
  const globalTotals = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
  for (const skin of skinsMod.ALL_SKINS) globalTotals[skin.character.tier]++;
  assert.deepEqual(globalTotals, { common: 170, uncommon: 27, rare: 101, epic: 62, legendary: 35, secret: 15 });
});

test('wave 6: EN and zh strings cover all 100 new skins and 10 crates', () => {
  const { STRINGS } = stringsMod;
  for (const skin of skinsMod.ALL_SKINS) {
    assert.ok(STRINGS.en[`skin.${skin.id}.name`], `missing EN ${skin.id}`);
    assert.ok(STRINGS.zh[`skin.${skin.id}.name`], `missing zh ${skin.id}`);
  }
  for (const crate of cratesMod.CRATES) {
    for (const suffix of ['name', 'desc']) {
      assert.ok(STRINGS.en[`crate.${crate.id}.${suffix}`], `missing EN crate.${crate.id}.${suffix}`);
      assert.ok(STRINGS.zh[`crate.${crate.id}.${suffix}`], `missing zh crate.${crate.id}.${suffix}`);
    }
    assert.equal(STRINGS.en[`crate.${crate.id}.desc`], crate.desc);
  }
  assert.equal(skinsMod.getSkin('volcano_magma_lamp').name, 'Magma Lamp');
  assert.equal(skinsMod.getSkin('clock_tower_clock_keeper').character.tier, 'epic');
  assert.equal(skinsMod.getSkin('night_market_bubble_tea').name, 'Bubble Tea');
  assert.equal(skinsMod.getSkin('fireworks_eclipse_comet').character.tier, 'secret');
});

test('wave 6: odds, prices and live refunds are unchanged', () => {
  assert.equal(lootMod.LOOT_COST, 50);
  assert.equal(lootMod.LOOT_TEN_COST, 500);
  assert.deepEqual(lootMod.LOOT_ODDS, { common: 499000, rare: 300000, epic: 150000, legendary: 50000, secret: 1000 });
  assert.equal(Object.values(lootMod.LOOT_ODDS).reduce((a, b) => a + b, 0), 1_000_000);
  // Merged duplicate refunds stay 5 / 10 / 20 / 40 / 50; Wave 6 does not change them.
  assert.deepEqual(lootMod.DUPLICATE_REFUND, { common: 5, rare: 10, epic: 20, legendary: 40, secret: 50 });
  assert.equal(lootMod.SECRET_REVEAL_TIMING.singleMs, 5100);
});

test('wave 6: missing-tier loot falls back to the nearest present tier without changing odds or costs', () => {
  const volcano = skinsMod.CRATE_LOOT_CATALOGUES.volcano;
  const clockTower = skinsMod.CRATE_LOOT_CATALOGUES.clock_tower;
  const fireworks = skinsMod.CRATE_LOOT_CATALOGUES.fireworks;
  assert.equal(lootMod.pickLootSkin('legendary', () => 0.99, volcano).tier, 'legendary');
  assert.equal(lootMod.pickLootSkin('secret', () => 0.99, volcano).tier, 'legendary');
  assert.equal(lootMod.pickLootSkin('legendary', () => 0.99, clockTower).tier, 'epic');
  assert.equal(lootMod.pickLootSkin('secret', () => 0.99, clockTower).tier, 'epic');
  assert.equal(lootMod.pickLootSkin('legendary', () => 0.99, fireworks).tier, 'epic');
  assert.equal(lootMod.pickLootSkin('secret', () => 0.99, fireworks).tier, 'secret');

  const seedFor = (tier) => {
    for (let seed = 1; seed < 200_000; seed++) {
      if (lootMod.rollLootTier(lootMod.createLootRng(seed)) === tier) return seed;
    }
    throw new Error(`no seed for ${tier}`);
  };
  const legendarySeed = seedFor('legendary');
  const secretSeed = seedFor('secret');
  const volcanoLegendary = lootMod.resolveLootOpen({
    balance: 50,
    owned: [],
    count: 1,
    seed: legendarySeed,
    catalogue: volcano,
  });
  assert.equal(volcanoLegendary.ok, true);
  assert.equal(volcanoLegendary.spent, 50);
  assert.equal(volcanoLegendary.results[0].tier, 'legendary', 'result tier is the real skin tier');
  assert.ok(volcano.some((entry) => entry.id === volcanoLegendary.results[0].skinId && entry.tier === 'legendary'));

  const volcanoSecret = lootMod.resolveLootOpen({
    balance: 50,
    owned: [lootMod.pickLootSkin('secret', () => 0.99, volcano).id],
    count: 1,
    seed: secretSeed,
    catalogue: volcano,
  });
  assert.equal(volcanoSecret.ok, true);
  assert.equal(volcanoSecret.spent, 50);
  assert.equal(volcanoSecret.results[0].tier, 'legendary');
  assert.equal(volcanoSecret.results[0].refund, 40, 'duplicate refund uses the real legendary tier');
  assert.equal(volcanoSecret.balanceAfter, 40);

  const fireworksSecret = lootMod.resolveLootOpen({
    balance: 50,
    owned: ['fireworks_eclipse_comet'],
    count: 1,
    seed: secretSeed,
    catalogue: fireworks,
  });
  assert.equal(fireworksSecret.ok, true);
  assert.equal(fireworksSecret.results[0].tier, 'secret');
  assert.equal(fireworksSecret.results[0].refund, 50);

  const sim = lootMod.simulateLoot(1234, 5000, clockTower);
  assert.equal(sim.total, 5000);
  assert.equal(sim.counts.legendary, 0);
  assert.equal(sim.counts.secret, 0);
  assert.equal(Object.values(sim.counts).reduce((a, b) => a + b, 0), 5000);
});

test('wave 6: panel odds equal roll table and every advertised Secret is reachable', () => {
  for (const crateId of WAVE6) {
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
  assert.deepEqual({ ...lootMod.crateLootOdds(skinsMod.CRATE_LOOT_CATALOGUES.volcano) }, {
    common: 499000,
    rare: 300000,
    epic: 150000,
    legendary: 51000,
    secret: 0,
  });
  assert.deepEqual({ ...lootMod.crateLootOdds(skinsMod.CRATE_LOOT_CATALOGUES.clock_tower) }, {
    common: 499000,
    rare: 300000,
    epic: 201000,
    legendary: 0,
    secret: 0,
  });
});

test('wave 6: UI copy and dynamic collection filters include the new crates', async () => {
  const html = await readFile(path.resolve('index.html'), 'utf8');
  assert.ok(html.includes('41 THEMED CRATES · 410 CHARACTERS'));
  assert.ok(html.includes('0 / 410 CRATE SKINS OWNED'));
  assert.equal(html.includes('10 THEMED CRATES'), false);
  assert.ok(html.includes('id="collection-crate-filters"'));
  const collectionSrc = await readFile(path.resolve('src/ui/collection.ts'), 'utf8');
  assert.ok(collectionSrc.includes('for (const crate of CRATES)'), 'collection chips are built from live CRATES');
  const lootUi = await readFile(path.resolve('src/ui/loot.ts'), 'utf8');
  assert.ok(lootUi.includes('sealFor'), 'crate sheet handles crates without a secret');
  const cheats = await readFile(path.resolve('src/cheats.ts'), 'utf8');
  assert.match(cheats, /410 crate character skins/);
  assert.ok(html.includes('OPEN 10 = 500 SPARKS'));
});

test('wave 6: all 100 new skins draw at 48 px and 56 px normal and Reduce Motion, no images or blends', async () => {
  const artSource = await readFile('src/game/charactersWave6.ts', 'utf8');
  const source = artSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/\bshadowBlur\b|\bshadowColor\b|\bshadowOffset/.test(source), false, 'no shadow blur');
  assert.equal(/globalCompositeOperation/.test(source), false, 'no additive composite');
  assert.equal(/\bnew\s+Image\b|drawImage\s*\(|createImageBitmap|\.src\s*=|fetch\s*\(/.test(source), false, 'no image requests');
  assert.equal(/\.(png|jpe?g|webp|gif|avif|svg)\b/i.test(source), false, 'no image files');
  assert.equal(/\b(lighter|screen|overlay)\b/.test(source), false, 'no additive blend words');
  assert.equal(/globalAlpha\s*=\s*([0-9.]+)/.test(source), false, 'no glow alpha > 25%');
  const mainArt = await readFile('src/game/characters.ts', 'utf8');
  assert.match(mainArt, /wave6 \? 0\.2/);
  assert.equal(/\bshadowBlur\b/.test(mainArt), false, 'no shadow blur in main art');

  for (const crateId of WAVE6) {
    const signatures = new Set();
    for (const skin of skinsMod.crateSkins(crateId)) {
      const sig = mockContext();
      charsMod.drawCharacterArt(sig, skin.character, 0.4, 24, {});
      signatures.add(sig.ops.filter((op) => op[0] !== 'translate' && op[0] !== 'rotate').map((op) => op[0] + (typeof op[1] === 'number' ? op[1].toFixed(2) : '')).join(','));
      for (const radius of [12, 14, 24, 64]) {
        for (const reducedMotion of [false, true]) {
          const ctx = mockContext();
          charsMod.drawCharacterArt(ctx, skin.character, 1.3, radius, { reducedMotion });
          assert.ok(ctx.ops.length > 20, `${skin.id} drew layered art at r=${radius}`);
          const paints = ctx.ops.filter((op) => op[0] === 'fill' || op[0] === 'stroke');
          assert.ok(paints.length > 10, `${skin.id} paints layered art`);
          for (const paint of paints) {
            assert.ok(paint[1] === 1 || paint[1] <= 0.25, `${skin.id} paint alpha ${paint[1]} is opaque or <= 25%`);
            assert.equal(paint[2], 'source-over', `${skin.id} uses source-over only`);
          }
          assert.ok(ctx.ops.filter((op) => op[0] === 'globalCompositeOperation').length === 0, `${skin.id} uses 0 additive draws`);
          for (const op of ctx.ops) {
            for (let i = 1; i < op.length; i++) {
              if (typeof op[i] === 'number') assert.ok(Number.isFinite(op[i]), `${skin.id} finite geometry`);
            }
          }
        }
      }
    }
    assert.equal(signatures.size, 10, `${crateId} all 10 forms draw differently`);
  }
});

test('wave 6: every new skin animates normal, runs effects with runTime, and freezes under Reduce Motion', () => {
  const wave6Skins = skinsMod.ALL_SKINS.filter((skin) => WAVE6.includes(skin.character.category));
  assert.equal(wave6Skins.length, 100);
  for (const skin of wave6Skins) {
    const a = mockContext();
    const b = mockContext();
    charsMod.drawCharacterArt(a, skin.character, 0.3, 28, { runTime: 0.2 });
    charsMod.drawCharacterArt(b, skin.character, 1.1, 28, { runTime: 0.8 });
    assert.notDeepEqual(a.ops, b.ops, `${skin.id} animates`);
    const noRun = mockContext();
    const withRun = mockContext();
    charsMod.drawCharacterArt(noRun, skin.character, 0.4, 28, {});
    charsMod.drawCharacterArt(withRun, skin.character, 0.4, 28, { runTime: 0.6 });
    assert.notDeepEqual(noRun.ops, withRun.ops, `${skin.id} run effects use runTime`);
    const stillA = mockContext();
    const stillB = mockContext();
    charsMod.drawCharacterArt(stillA, skin.character, 0.3, 28, { reducedMotion: true, runTime: 0.2 });
    charsMod.drawCharacterArt(stillB, skin.character, 1.1, 28, { reducedMotion: true, runTime: 0.8 });
    assert.deepEqual(stillA.ops, stillB.ops, `${skin.id} Reduce Motion is still`);
  }
  const eclipse = skinsMod.getSkin('fireworks_eclipse_comet');
  const still = mockContext();
  charsMod.drawCharacterArt(still, eclipse.character, 0.9, 56, { reducedMotion: true, runTime: 0.5 });
  const paints = still.ops.filter((op) => op[0] === 'fill' || op[0] === 'stroke');
  assert.ok(paints.length > 10);
  const noRunStill = mockContext();
  charsMod.drawCharacterArt(noRunStill, eclipse.character, 0.9, 56, { reducedMotion: true });
  assert.deepEqual(still.ops, noRunStill.ops, 'Reduce Motion draws no run effects');
});

test('wave 6: crates without a secret never glow near-secret; FIREWORKS does', () => {
  const volcanoRows = cratesMod.skinsInCrate('volcano');
  const nine = new Set(volcanoRows.slice(0, 9).map((row) => row.id));
  const status = retentionMod.crateCardStatus('volcano', nine);
  assert.equal(status.progress, '9/10');
  assert.equal(status.secretOwned, false);
  assert.equal(status.nearSecret, false);
  assert.equal(retentionMod.crateCardStatus('volcano', new Set(volcanoRows.map((row) => row.id))).secretOwned, false);

  const fireworksRows = cratesMod.skinsInCrate('fireworks');
  const noSecret = new Set(fireworksRows.filter((row) => row.tier !== 'secret').slice(0, 9).map((row) => row.id));
  assert.equal(retentionMod.crateCardStatus('fireworks', noSecret).nearSecret, true);
  assert.equal(retentionMod.crateCardStatus('fireworks', new Set(fireworksRows.map((row) => row.id))).secretOwned, true);
});

test('wave 6: old saves get all 10 crates at 0 / 10 with no free SPARKS and migration is idempotent', () => {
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
  for (const crateId of WAVE6) {
    const owned = skinsMod.crateSkins(crateId).filter((skin) => first.current.owned.includes(skin.id));
    assert.equal(owned.length, 0, `${crateId} starts at 0 / 10`);
  }
  assert.equal(first.current.owned.includes('fireworks_eclipse_comet'), false);
  const afterFirst = storage.getItem('neonDodge.save');
  const second = new saveMod.SaveStore();
  assert.equal(second.current.sparks, 640);
  assert.equal(storage.getItem('neonDodge.save'), afterFirst, 'second load does not rewrite the save');
  for (const crateId of WAVE6) {
    const result = first.openCrateBox(crateId, 1, 42);
    assert.equal(result.ok, true, `${crateId} opens`);
    assert.equal(result.spent, 50);
  }
});

test('wave 6: DEV ALLSKINS owns all 410 skins and 24 seals without adding SPARKS', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify({ ...saveMod.defaultSave(), sparks: 60, sparksAt: 100, updatedAt: 100 }));
  const result = cheatsMod.applyCheatCode('ALLSKINS');
  assert.equal(result.ok, true);
  assert.match(result.message, /410/);
  const store = new saveMod.SaveStore();
  assert.equal(store.current.owned.length, 410);
  assert.equal(store.current.owned.filter((id) => skinsMod.isSkinId(id)).length, 410);
  assert.equal(Object.values(skinsMod.CRATE_SECRET_IDS).length, 24);
  for (const id of Object.values(skinsMod.CRATE_SECRET_IDS)) assert.ok(store.current.owned.includes(id), `${id} owned`);
  assert.ok(store.current.owned.includes('fireworks_eclipse_comet'));
  assert.equal(store.current.sparks, 60);
  const info = cheatsMod.CHEAT_CODES.find((entry) => entry.code === 'ALLSKINS');
  assert.match(info.description, /410/);
});
