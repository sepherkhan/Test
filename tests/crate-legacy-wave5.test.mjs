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
let wave4Mod;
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
    ['wave4', 'src/game/charactersWave4.ts'],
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
    else if (name === 'wave4') wave4Mod = mod;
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

const WAVE5 = ['camping', 'cinema', 'ninja', 'clinic', 'detective'];
const WAVE6 = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
const LIVE_12 = ['spaceship', 'animal', 'alien', 'car', 'christmas', 'sports', 'food', 'music', 'fantasy', 'robot', 'ocean', 'dinosaur'];
const OLD_EXTRA = ['pickleball', 'garden', 'weather', 'toybox', 'school'];
const ALL_CRATES = [...LIVE_12, ...OLD_EXTRA, ...WAVE5];

const EXPECTED_COLORS = {
  camping: '#FF7A1A',
  cinema: '#E6396B',
  ninja: '#7A5CFF',
  clinic: '#4FD6C8',
  detective: '#FFC107',
};

const EXPECTED_TIERS = ['common', 'common', 'common', 'common', 'uncommon', 'uncommon', 'uncommon', 'rare', 'rare', 'epic'];

const EXPECTED_NAMES = {
  camping_tent: ['Camp Tent', '露营帐篷', 'common'],
  camping_fire: ['Camp Fire', '篝火', 'common'],
  camping_pack: ['Trail Pack', '徒步背包', 'common'],
  camping_pinecone: ['Pine Cone', '松果', 'common'],
  camping_marshmallow: ['Toasty Marsh', '烤棉花糖', 'uncommon'],
  camping_lantern: ['Glow Lantern', '露营灯', 'uncommon'],
  camping_map: ['Trail Map', '路线图', 'uncommon'],
  camping_canoe: ['Lake Canoe', '湖上独木舟', 'rare'],
  camping_pines: ['Tall Pines', '高松树', 'rare'],
  camping_ranger: ['Park Ranger', '护林员', 'epic'],
  cinema_reel: ['Film Reel', '胶片盘', 'common'],
  cinema_popcorn: ['Popcorn', '爆米花', 'common'],
  cinema_ticket: ['Ticket Stub', '电影票', 'common'],
  cinema_poster: ['Movie Poster', '海报', 'common'],
  cinema_projector: ['Projector', '放映机', 'uncommon'],
  cinema_carpet: ['Red Carpet', '红毯', 'uncommon'],
  cinema_chair: ['Director Chair', '导演椅', 'uncommon'],
  cinema_hero: ['Hero Cutout', '英雄立牌', 'rare'],
  cinema_plane: ['Stunt Plane', '特技飞机', 'rare'],
  cinema_oscar: ['Golden Oscar', '金像奖', 'epic'],
  ninja_scroll: ['Scroll Kid', '卷轴小子', 'common'],
  ninja_star: ['Throwing Star', '手里剑', 'common'],
  ninja_bento: ['Bento Box', '便当盒', 'common'],
  ninja_pack: ['Stealth Pack', '忍者包', 'common'],
  ninja_dart: ['Bamboo Dart', '竹箭', 'uncommon'],
  ninja_smoke: ['Smoke Bomb', '烟雾弹', 'uncommon'],
  ninja_brush: ['Brush Stroke', '毛笔字', 'uncommon'],
  ninja_clone: ['Shadow Clone', '影分身', 'rare'],
  ninja_bell: ['Temple Bell', '寺庙铃', 'rare'],
  ninja_master: ['Ninja Master', '忍者大师', 'epic'],
  clinic_cap: ['Nurse Cap', '护士帽', 'common'],
  clinic_pill: ['Pill Pal', '药丸伙伴', 'common'],
  clinic_pack: ['Cool Pack', '冰袋', 'common'],
  clinic_blanket: ['Warm Blanket', '暖毯', 'common'],
  clinic_scope: ['Stethoscope', '听诊器', 'uncommon'],
  clinic_bandage: ['Bandage Bud', '创可贴', 'uncommon'],
  clinic_card: ['Get Well Card', '康复卡', 'uncommon'],
  clinic_cloud: ['Care Cloud', '护理云', 'rare'],
  clinic_heart: ['Heart Beat', '心跳', 'rare'],
  clinic_doctor: ['Head Doctor', '主治医生', 'epic'],
  detective_magnifier: ['Magnifier', '放大镜', 'common'],
  detective_inkpad: ['Ink Pad', '印泥', 'common'],
  detective_clue: ['Clue Note', '线索便条', 'common'],
  detective_casefile: ['Case File', '案卷', 'common'],
  detective_spyglass: ['Spyglass', '望远镜', 'uncommon'],
  detective_print: ['Fingerprint', '指纹', 'uncommon'],
  detective_coat: ['Trench Coat', '风衣', 'uncommon'],
  detective_watch: ['Night Watch', '夜巡', 'rare'],
  detective_code: ['Secret Code', '密码', 'rare'],
  detective_sleuth: ['Top Sleuth', '神探', 'epic'],
};

const EXPECTED_DESCS = {
  camping: 'Camp pals. One bigfoot.',
  cinema: 'Movie pals. One king.',
  ninja: 'Ninja pals. One master.',
  clinic: 'Clinic pals. One cure.',
  detective: 'Case pals. One mind.',
};

const EXPECTED_ZH_DESCS = {
  camping: '露营朋友，藏着大脚怪。',
  cinema: '电影朋友，藏着银幕国王。',
  ninja: '忍者朋友，藏着一位宗师。',
  clinic: '诊所朋友，藏着奇迹药水。',
  detective: '侦探朋友，藏着一位大师。',
};

const EXPECTED_SEALS = {
  camping: 'camping_ranger',
  cinema: 'cinema_oscar',
  ninja: 'ninja_master',
  clinic: 'clinic_doctor',
  detective: 'detective_sleuth',
};

test('wave 5: CAMPING, CINEMA, NINJA, CLINIC, DETECTIVE follow SCHOOL with 10 skins and 4/3/2/1 tiers (deduped live set)', () => {
  assert.deepEqual(cratesMod.CRATE_WAVE4B_IDS, WAVE5);
  assert.deepEqual(cratesMod.CRATE_WAVE4_IDS, ['pickleball', ...OLD_EXTRA.slice(1)]);
  assert.deepEqual(cratesMod.SHOP_NEW_WAVE_IDS, [...cratesMod.CRATE_WAVE4_IDS, ...WAVE5]);
  assert.deepEqual(cratesMod.CRATES.slice(0, 22).map((crate) => crate.id), ALL_CRATES);
  assert.deepEqual(cratesMod.CRATES.slice(17, 22).map((crate) => crate.id), WAVE5);
  assert.deepEqual(cratesMod.CRATES.slice(12, 17).map((crate) => crate.id), ['pickleball', ...OLD_EXTRA.slice(1)]);
  assert.equal(cratesMod.CRATES.length, 41);

  const prefixes = { camping: 'camping_', cinema: 'cinema_', ninja: 'ninja_', clinic: 'clinic_', detective: 'detective_' };
  for (const crate of WAVE5) {
    const def = cratesMod.getCrate(crate);
    assert.equal(def.name, crate.toUpperCase());
    assert.equal(def.color, EXPECTED_COLORS[crate], `${crate} accent`);
    assert.match(def.border, /^#[0-9a-fA-F]{6}$/);
    assert.match(def.ink, /^#[0-9a-fA-F]{6}$/);
    assert.ok(def.glow.length > 0);
    assert.equal(def.desc, EXPECTED_DESCS[crate]);
    assert.equal(def.tagline, def.desc);
    const rows = cratesMod.skinsInCrate(crate);
    assert.equal(rows.length, 10, `${crate} has 10 skins`);
    assert.deepEqual(rows.map((row) => row.tier), EXPECTED_TIERS, `${crate} tiers 4/3/2/1`);
    for (const row of rows) {
      assert.ok(row.id.startsWith(prefixes[crate]), `${row.id} prefix`);
      assert.equal(stringsMod.STRINGS.en[`skin.${row.id}.name`], row.name);
      assert.match(row.ink, /^#[0-9a-fA-F]{6}$/);
      assert.equal(row.palette.length, 4);
      for (const hex of row.palette) assert.match(hex, /^#[0-9a-fA-F]{6}$/);
      assert.ok((row.effects?.length ?? 0) >= 2, `${row.id} has effects`);
    }
    assert.equal(new Set(rows.map((row) => row.form)).size, 10, `${crate} forms are unique`);
    const seal = rows.find((row) => row.id === cratesMod.CRATE_SECRET_IDS[crate]);
    assert.ok(seal, `${crate} seal exists`);
    assert.equal(seal.id, EXPECTED_SEALS[crate]);
    assert.equal(seal.tier, 'epic', `${crate} seal is the single Epic`);
    assert.equal(rows.filter((row) => row.tier === 'secret').length, 0);
    assert.equal(rows.filter((row) => row.tier === 'legendary').length, 0);
    assert.equal(skinsMod.CRATE_LOOT_CATALOGUES[crate].length, 10);
  }
  for (const ghost of ['camping_tent_tot', 'camping_bigfoot_pal', 'cinema_screen_king', 'ninja_grandmaster', 'clinic_miracle_cure', 'detective_mastermind']) {
    assert.equal(skinsMod.isSkinId(ghost), false, `${ghost} is not a duplicate catalogue id`);
  }
  assert.equal(Object.keys(cratesMod.CRATE_SECRET_IDS).length, 24);
  assert.equal(new Set(Object.values(cratesMod.CRATE_SECRET_IDS)).size, 24);
  assert.equal(skinsMod.ALL_SKINS.length, 410);
  assert.equal(skinsMod.CRATE_SKINS.length, 410);
  assert.equal(skinsMod.COLLECTION_SKINS.length, 410);
  assert.equal(new Set(skinsMod.ALL_SKINS.map((skin) => skin.id)).size, 410);
  assert.equal(new Set(skinsMod.ALL_SKINS.map((skin) => skin.name)).size, 410);
});

test('wave 5: live EN/ZH names, crate strings and branch crate colours match the brief', () => {
  const { STRINGS } = stringsMod;
  for (const crate of WAVE5) {
    assert.equal(STRINGS.en[`crate.${crate}.name`], crate.toUpperCase());
    assert.ok(STRINGS.zh[`crate.${crate}.name`], `missing ZH crate.${crate}.name`);
    assert.equal(STRINGS.en[`crate.${crate}.desc`], EXPECTED_DESCS[crate]);
    assert.equal(STRINGS.zh[`crate.${crate}.desc`], EXPECTED_ZH_DESCS[crate]);
    assert.ok(Array.from(STRINGS.en[`crate.${crate}.desc`]).length <= 24);
    assert.ok(Array.from(STRINGS.zh[`crate.${crate}.desc`]).length <= 24);
    assert.equal(cratesMod.getCrate(crate).color, EXPECTED_COLORS[crate]);
  }
  assert.equal(Object.keys(EXPECTED_NAMES).length, 50);
  for (const row of cratesMod.CRATE_SKIN_ROWS.filter((entry) => WAVE5.includes(entry.crate))) {
    const [en, zh, tier] = EXPECTED_NAMES[row.id];
    assert.equal(row.name, en, `${row.id} EN name`);
    assert.equal(row.tier, tier, `${row.id} tier`);
    assert.equal(STRINGS.en[`skin.${row.id}.name`], en);
    assert.equal(STRINGS.zh[`skin.${row.id}.name`], zh);
    assert.ok(Array.from(en).length <= 14, `${row.id} EN <= 14 chars`);
    assert.ok(Array.from(zh).length <= 6, `${row.id} ZH <= 6 chars`);
  }
});

test('wave 5: duplicate gate passes 260 live vs 50 new and 120 vs 290; catches duplicates and long names', () => {
  const rows = cratesMod.CRATE_SKIN_ROWS;
  const toGate = (row) => ({
    id: row.id,
    name: row.name,
    zhName: stringsMod.STRINGS.zh[`skin.${row.id}.name`],
  });
  const live = rows.filter((row) => !WAVE5.includes(row.crate) && !WAVE6.includes(row.crate)).map(toGate);
  const added = rows.filter((row) => WAVE5.includes(row.crate)).map(toGate);
  assert.equal(live.length, 260);
  assert.equal(added.length, 50);
  const report = gateMod.checkCrateWave3Names(live, added, {
    requireLiveCount: 260,
    requireAddedCount: 50,
    maxEnLength: 14,
    maxZhLength: 6,
  });
  assert.equal(report.ok, true, report.violations.join('\n'));
  assert.equal(report.checkedLive, 260);
  assert.equal(report.checkedNew, 50);

  const live12 = rows.filter((row) => LIVE_12.includes(row.crate)).map(toGate);
  const added100 = rows.filter((row) => !LIVE_12.includes(row.crate)).map(toGate);
  assert.equal(live12.length, 120);
  assert.equal(added100.length, 290);
  const full = gateMod.checkCrateWave3Names(live12, added100, { requireLiveCount: 120, requireAddedCount: 290 });
  assert.equal(full.ok, true, full.violations.join('\n'));
  assert.equal(full.checkedLive, 120);
  assert.equal(full.checkedNew, 290);

  const cloneEn = { ...added[0], id: 'camping_cloneen', name: live[0].name, zhName: '克隆测试' };
  const cloneZh = { ...added[1], id: 'camping_clonezh', name: 'Fresh Test Name', zhName: live[0].zhName };
  const bad = gateMod.checkCrateWave3Names(live, [...added, cloneEn, cloneZh], { maxEnLength: 14, maxZhLength: 6 });
  assert.equal(bad.ok, false);
  assert.ok(bad.violations.some((v) => v.includes('EN collision with live')));
  assert.ok(bad.violations.some((v) => v.includes('ZH collision with live')));

  const repeat = gateMod.checkCrateWave3Names(live, [...added, { ...added[0], name: 'Other New Name', zhName: '其他名字' }], { maxZhLength: 6 });
  assert.equal(repeat.ok, false);
  assert.ok(repeat.violations.some((v) => v.includes('ID repeat')));

  const longEn = gateMod.checkCrateWave3Names(live, [...added, { id: 'camping_longen', name: 'This Name Is Far Too Long', zhName: '短名字' }], { maxEnLength: 14, maxZhLength: 6 });
  assert.equal(longEn.ok, false);
  assert.ok(longEn.violations.some((v) => v.includes('over 14 chars')));
  const longZh = gateMod.checkCrateWave3Names(live, [...added, { id: 'camping_longzh', name: 'Short Name', zhName: '名字超过了六个字' }], { maxEnLength: 14, maxZhLength: 6 });
  assert.equal(longZh.ok, false);
  assert.ok(longZh.violations.some((v) => v.includes('over 6 chars')));
});

test('wave 5: odds, 50/500 costs and refunds stay unchanged and real Secret rolls map to the Epic seal', () => {
  assert.deepEqual(lootMod.LOOT_ODDS, { common: 499000, rare: 300000, epic: 150000, legendary: 50000, secret: 1000 });
  assert.equal(lootMod.LOOT_COST, 50);
  assert.equal(lootMod.LOOT_TEN_COST, 500);
  assert.deepEqual(lootMod.DUPLICATE_REFUND, { common: 5, rare: 10, epic: 20, legendary: 40, secret: 50 });
  assert.equal('uncommon' in lootMod.DUPLICATE_REFUND, false);

  for (const crate of WAVE5) {
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crate];
    const ids = new Set(skinsMod.crateSkins(crate).map((skin) => skin.id));
    for (const count of [1, 10]) {
      const result = lootMod.resolveLootOpen({ balance: 1000, owned: [], count, seed: 4242, catalogue });
      assert.equal(result.ok, true, `${crate} ${count}x opens`);
      assert.equal(result.spent, count === 1 ? 50 : 500, `${crate} ${count}x cost`);
      assert.equal(result.results.length, count);
      assert.ok(result.results.every((entry) => ids.has(entry.skinId)), `${crate} drops only its own skins`);
    }
    const secret = lootMod.resolveLootOpen({ balance: 100, owned: [], count: 1, seed: 43, catalogue });
    assert.equal(secret.ok, true);
    assert.equal(secret.results[0].tier, 'secret', `${crate} real Secret tier`);
    assert.equal(secret.results[0].skinId, cratesMod.CRATE_SECRET_IDS[crate], `${crate} real Secret goes to its seal`);
    const sim = lootMod.simulateLoot(9001, 4000, catalogue);
    assert.equal(sim.total, 4000);
    assert.equal(Object.values(sim.counts).reduce((a, b) => a + b, 0), 4000);
    for (const tier of lootMod.LOOT_TIERS) assert.ok(sim.counts[tier] > 0, `${crate} bucket ${tier} maps to a pool`);
  }
});

test('wave 5: old saves keep every owned skin, new crates start at 0/10, save keys unchanged', () => {
  for (const crate of WAVE5) {
    const storage = memoryStorage();
    globalThis.window = { localStorage: storage };
    const old = {
      ...saveMod.defaultSave(),
      sparks: 640,
      sparksAt: 100,
      owned: ['ship-starhopper', 'alien-xeno-queen', 'robot_core', 'ocean_kraken', 'dino_trexking', 'sport_champ'],
      skin: 'dino_trexking',
      skinAt: 100,
      best: 3210,
      updatedAt: 100,
    };
    storage.setItem('neonDodge.save', JSON.stringify(old));
    const first = new saveMod.SaveStore();
    assert.equal(first.current.sparks, 640, 'no free SPARKS');
    assert.equal(first.current.best, 3210);
    assert.equal(first.current.skin, 'dino_trexking');
    for (const id of old.owned) assert.ok(first.current.owned.includes(id), `${id} kept`);
    assert.deepEqual(first.current.owned.slice().sort(), [...old.owned].sort(), 'old save keeps exactly its owned skins');
    const owned = skinsMod.crateSkins(crate).filter((skin) => first.current.owned.includes(skin.id));
    assert.equal(owned.length, 0, `${crate} starts at 0 / 10`);
    assert.equal(first.current.owned.includes(cratesMod.CRATE_SECRET_IDS[crate]), false, `${crate} seal not owned`);
    const afterFirst = storage.getItem('neonDodge.save');
    const second = new saveMod.SaveStore();
    assert.deepEqual(second.current.owned.slice().sort(), [...old.owned].sort());
    assert.equal(storage.getItem('neonDodge.save'), afterFirst, 'second load does not rewrite the save');
  }
});

test('wave 5: DEV ALLSKINS grants all 410 skins including the live wave 5 skins and 24 seals', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify({ ...saveMod.defaultSave(), sparks: 60, sparksAt: 100, updatedAt: 100 }));
  const result = cheatsMod.applyCheatCode('ALLSKINS');
  assert.equal(result.ok, true);
  assert.match(result.message, /410/);
  const store = new saveMod.SaveStore();
  assert.equal(store.current.owned.length, 410);
  assert.equal(store.current.owned.filter((id) => skinsMod.isSkinId(id)).length, 410);
  for (const crate of WAVE5) {
    for (const skin of skinsMod.crateSkins(crate)) assert.ok(store.current.owned.includes(skin.id), `${skin.id} owned`);
  }
  const secretIds = Object.values(skinsMod.CRATE_SECRET_IDS);
  assert.equal(secretIds.length, 24);
  for (const id of secretIds) assert.ok(store.current.owned.includes(id), `${id} owned by ALLSKINS`);
  assert.equal(store.current.sparks, 60, 'ALLSKINS does not add SPARKS');
  const info = cheatsMod.CHEAT_CODES.find((entry) => entry.code === 'ALLSKINS');
  assert.match(info.description, /410/);
});

test('wave 5: all 50 live wave 5 skins draw at 48 px and big sizes, normal and Reduce Motion, finite geometry', () => {
  for (const crate of WAVE5) {
    for (const skin of skinsMod.crateSkins(crate)) {
      for (const radius of [12, 24, 28, 64]) {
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
  }
});

test('wave 5: every live wave 5 skin animates normally and freezes under Reduce Motion; Reduce Motion drops run effects', () => {
  for (const crate of WAVE5) {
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
    const seal = skinsMod.crateSkins(crate).find((skin) => skin.character.tier === 'epic');
    const reducedNoRun = mockContext();
    const reducedWithRun = mockContext();
    charsMod.drawCharacterArt(reducedNoRun, seal.character, 0.4, 40, { reducedMotion: true });
    charsMod.drawCharacterArt(reducedWithRun, seal.character, 0.4, 40, { reducedMotion: true, runTime: 0.6 });
    assert.deepEqual(reducedNoRun.ops, reducedWithRun.ops, 'Reduce Motion draws no run effects');
  }
});

test('wave 5: live art source has no shadowBlur, no additive composites, no images and calm alpha', async () => {
  const artSource = await readFile('src/game/charactersWave4.ts', 'utf8');
  const revealSource = await readFile('src/ui/crateWave3Reveal.ts', 'utf8');
  for (const [name, rawSource] of [['charactersWave4.ts', artSource], ['crateWave3Reveal.ts', revealSource]]) {
    const source = rawSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(/\bshadowBlur\b|\bshadowColor\b|\bshadowOffset/.test(source), false, `${name} has no shadow`);
    assert.equal(/globalCompositeOperation/.test(source), false, `${name} has no additive composite`);
    assert.equal(/\bnew\s+Image\b|drawImage\s*\(|createImageBitmap|\.src\s*=|fetch\s*\(/.test(source), false, `${name} has no image requests`);
    assert.equal(/\.(png|jpe?g|webp|gif|avif|svg)\b/i.test(source), false, `${name} references no image files`);
    assert.equal(/\b(lighter|screen|overlay)\b/.test(source), false, `${name} has no additive blend words`);
  }
  for (const match of revealSource.matchAll(/globalAlpha\s*=\s*([0-9.]+)/g)) {
    assert.ok(Number(match[1]) <= 0.25, `reveal globalAlpha ${match[1]} must stay at 25% or less`);
  }
  for (const crate of WAVE5) {
    for (const skin of skinsMod.crateSkins(crate)) {
      for (const reducedMotion of [false, true]) {
        const ctx = mockContext();
        charsMod.drawCharacterArt(ctx, skin.character, 0.9, 28, { reducedMotion, runTime: 0.6 });
        const paints = ctx.ops.filter((op) => op[0] === 'fill' || op[0] === 'stroke');
        assert.ok(paints.length > 10, `${skin.id} paints layers`);
        for (const paint of paints) {
          assert.ok(paint[1] === 1 || paint[1] <= 0.25, `${skin.id} paint alpha ${paint[1]} is opaque or <= 25%`);
          assert.equal(paint[2], 'source-over', `${skin.id} uses source-over only`);
        }
        assert.equal(ctx.ops.filter((op) => op[0] === 'globalCompositeOperation').length, 0, `${skin.id} has 0 additive draws`);
      }
    }
  }
});

test('wave 5: live Epic seal reveal cues animate normal and stay static under Reduce Motion', () => {
  const seals = WAVE5.map((crate) => EXPECTED_SEALS[crate]);
  for (const skinId of seals) {
    assert.equal(wave4Mod.isWave4SecretSkinId(skinId), true);
    assert.equal(wave4Mod.isWave4SecretSkinId('camping_tent'), false);
    assert.ok(wave4Mod.WAVE4_SEAL_SKIN_IDS.includes(skinId));

    const a = mockContext();
    const b = mockContext();
    const c = mockContext();
    wave4Mod.drawWave4SecretReveal(a, skinId, 60, 0, false);
    wave4Mod.drawWave4SecretReveal(b, skinId, 60, 0.25, false);
    wave4Mod.drawWave4SecretReveal(c, skinId, 60, 0.7, false);
    assert.notDeepEqual(a.ops, b.ops, `${skinId} reveal animates`);
    assert.notDeepEqual(b.ops, c.ops, `${skinId} reveal keeps animating`);
    const scaleAtStart = a.ops.find((op) => op[0] === 'scale');
    assert.ok(scaleAtStart && Math.abs(scaleAtStart[1] - 0.92) < 1e-6, `${skinId} tile starts at 0.92 scale`);
    const full = mockContext();
    wave4Mod.drawWave4SecretReveal(full, skinId, 60, 0.5, false);
    const scaleAtHalf = full.ops.find((op) => op[0] === 'scale');
    assert.ok(scaleAtHalf && Math.abs(scaleAtHalf[1] - 1) < 1e-6, `${skinId} tile reaches 1.0 scale`);

    const stillA = mockContext();
    const stillB = mockContext();
    wave4Mod.drawWave4SecretReveal(stillA, skinId, 60, 0, true);
    wave4Mod.drawWave4SecretReveal(stillB, skinId, 60, 1.4, true);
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

test('wave 5: crate list markup, filters and collection colours include all 41 crates with branch colours', async () => {
  const html = await readFile('index.html', 'utf8');
  const collectionSrc = await readFile('src/ui/collection.ts', 'utf8');
  assert.ok(html.includes('41 THEMED CRATES · 410 CHARACTERS'));
  assert.ok(html.includes('0 / 410 CRATE SKINS OWNED'));
  assert.ok(html.includes('id="collection-crate-filters"'));
  assert.ok(html.includes('Collected 0 of 0'));
  assert.ok(collectionSrc.includes('for (const crate of CRATES)'), 'crate chips are built from live CRATES');
  for (const crate of [...OLD_EXTRA.slice(1), ...WAVE5]) {
    assert.ok(cratesMod.CRATES.some((entry) => entry.id === crate), `${crate} live crate`);
    assert.ok(collectionSrc.includes('for (const crate of CRATES)'), `${crate} collection chip comes from live CRATES`);
  }
  const lootUi = await readFile('src/ui/loot.ts', 'utf8');
  assert.equal(lootUi.includes('CRATE_ICONS'), false, 'grid tiles use no icon art');
  const css = await readFile('src/style.css', 'utf8');
  for (const crate of WAVE5) {
    assert.ok(css.includes(`[data-crate='${crate}']`), `${crate} collection colour`);
    assert.ok(css.toLowerCase().includes(EXPECTED_COLORS[crate].toLowerCase()), `${crate} uses its crate colour`);
  }
});
