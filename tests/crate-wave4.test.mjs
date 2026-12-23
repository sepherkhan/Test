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
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-wave4-'));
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

const WAVE4 = ['garden', 'weather', 'toybox', 'school'];
const WAVE5 = ['camping', 'cinema', 'ninja', 'clinic', 'detective'];
const NEW9 = [...WAVE4, ...WAVE5];
const LIVE_12 = ['spaceship', 'animal', 'alien', 'car', 'christmas', 'sports', 'food', 'music', 'fantasy', 'robot', 'ocean', 'dinosaur'];
const NEW_WAVE5 = ['deep_sea', 'big_top', 'robot_lab', 'pirate_crew', 'frost', 'dino_park', 'bloom', 'ghosts', 'spellbook'];
const WAVE6 = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
const ALL_CRATES = [...LIVE_12, 'pickleball', ...NEW9, ...NEW_WAVE5, ...WAVE6];

const EXPECTED_TIERS = {
  garden: ['common', 'common', 'common', 'common', 'uncommon', 'uncommon', 'uncommon', 'rare', 'rare', 'epic'],
  weather: ['common', 'common', 'common', 'common', 'uncommon', 'uncommon', 'uncommon', 'rare', 'rare', 'epic'],
  toybox: ['common', 'common', 'common', 'common', 'uncommon', 'uncommon', 'uncommon', 'rare', 'rare', 'epic'],
  school: ['common', 'common', 'common', 'common', 'uncommon', 'uncommon', 'uncommon', 'rare', 'rare', 'epic'],
};

const EXPECTED_COLORS = {
  garden: '#3CCB6E',
  weather: '#B8F0FF',
  toybox: '#FFB13C',
  school: '#6C8CFF',
};

const EXPECTED_NAMES = {
  garden_sprout: ['Sprout Pal', '芽芽伙伴'],
  garden_ladybug: ['Dot Ladybug', '点点瓢虫'],
  garden_wateringcan: ['Watering Can', '洒水壶'],
  garden_snail: ['Garden Snail', '花园蜗牛'],
  garden_mushroom: ['Moss Mushroom', '苔藓蘑菇'],
  garden_bee: ['Busy Bee', '勤劳小蜂'],
  garden_trowel: ['Tiny Trowel', '小铲子'],
  garden_rose: ['Rose Knight', '玫瑰骑士'],
  garden_sunflower: ['Sunny Bloom', '向阳花'],
  garden_gnome: ['Garden Keeper', '花园守护者'],
  weather_sun: ['Sunny Pal', '晴天宝宝'],
  weather_cloud: ['Puff Cloud', '云朵团子'],
  weather_rain: ['Rainy Drop', '小雨点'],
  weather_snow: ['Snow Flake', '小雪花'],
  weather_wind: ['Breezy Wind', '微风'],
  weather_rainbow: ['Mini Rainbow', '小彩虹'],
  weather_fog: ['Misty Fog', '雾团团'],
  weather_storm: ['Storm Cloud', '雷雨云'],
  weather_sunset: ['Sunset Glow', '晚霞'],
  weather_thunder: ['Thunder King', '雷霆之王'],
  toybox_block: ['Toy Block', '积木块'],
  toybox_ball: ['Bouncy Ball', '弹力球'],
  toybox_top: ['Spinning Top', '陀螺'],
  toybox_kite: ['Paper Kite', '纸风筝'],
  toybox_windup: ['Wind-Up Bot', '发条机器人'],
  toybox_train: ['Toy Train', '小火车'],
  toybox_drum: ['Toy Drum', '玩具小鼓'],
  toybox_teddy: ['Teddy Bear', '泰迪熊'],
  toybox_plane: ['Sky Toy', '天空玩具'],
  toybox_king: ['Toybox King', '玩具国王'],
  school_book: ['Book Buddy', '书本伙伴'],
  school_pencil: ['Pencil Pal', '铅笔伙伴'],
  school_apple: ['Red Apple', '红苹果'],
  school_bag: ['Book Bag', '小书包'],
  school_ruler: ['Ruler Kid', '尺子小子'],
  school_globe: ['Tiny Globe', '小地球'],
  school_brush: ['Paint Brush', '画笔'],
  school_science: ['Science Kid', '科学小子'],
  school_bell: ['School Bell', '校园铃'],
  school_honor: ['Honor Student', '荣誉学生'],
};

test('wave 4: GARDEN, WEATHER, TOYBOX, SCHOOL follow DINOSAUR with 10 skins and 4/3/2/1 tiers', () => {
  assert.deepEqual(cratesMod.CRATE_WAVE4_IDS, ['pickleball', ...WAVE4]);
  assert.deepEqual(cratesMod.CRATES.map((crate) => crate.id), ALL_CRATES);
  assert.deepEqual(cratesMod.CRATES.slice(17, 22).map((crate) => crate.id), WAVE5);
  assert.deepEqual(cratesMod.CRATES.slice(12, 17).map((crate) => crate.id), ['pickleball', ...WAVE4]);
  assert.deepEqual(cratesMod.CRATES.slice(10, 12).map((crate) => crate.id), ['ocean', 'dinosaur']);
  assert.equal(cratesMod.CRATES.length, 41);

  const prefixes = { garden: 'garden_', weather: 'weather_', toybox: 'toybox_', school: 'school_' };
  for (const crate of WAVE4) {
    const def = cratesMod.getCrate(crate);
    assert.equal(def.color, EXPECTED_COLORS[crate], `${crate} accent`);
    assert.match(def.border, /^#[0-9a-fA-F]{6}$/);
    assert.match(def.ink, /^#[0-9a-fA-F]{6}$/);
    assert.ok(def.desc.length > 0 && def.desc.length <= 24);
    assert.equal(def.tagline, def.desc);
    const rows = cratesMod.skinsInCrate(crate);
    assert.equal(rows.length, 10, `${crate} has 10 skins`);
    assert.deepEqual(rows.map((row) => row.tier), EXPECTED_TIERS[crate], `${crate} tiers 4/3/2/1`);
    for (const row of rows) {
      assert.ok(row.id.startsWith(prefixes[crate]), `${row.id} prefix`);
      assert.equal(stringsMod.STRINGS.en[`skin.${row.id}.name`], row.name);
      assert.match(row.ink, /^#[0-9a-fA-F]{6}$/);
      assert.equal(row.palette.length, 4);
      for (const hex of row.palette) assert.match(hex, /^#[0-9a-fA-F]{6}$/);
    }
    assert.equal(new Set(rows.map((row) => row.form)).size, 10, `${crate} forms are unique`);
    const seal = rows.find((row) => row.id === cratesMod.CRATE_SECRET_IDS[crate]);
    assert.ok(seal, `${crate} seal exists`);
    assert.equal(seal.tier, 'epic', `${crate} seal is the single Epic`);
    assert.equal(rows.filter((row) => row.tier === 'secret').length, 0);
    assert.equal(rows.filter((row) => row.tier === 'legendary').length, 0);
  }
  assert.equal(Object.keys(cratesMod.CRATE_SECRET_IDS).length, 24);
  assert.equal(new Set(Object.values(cratesMod.CRATE_SECRET_IDS)).size, 24);
  assert.equal(skinsMod.ALL_SKINS.length, 410);
  assert.equal(skinsMod.CRATE_SKINS.length, 410);
  assert.equal(skinsMod.COLLECTION_SKINS.length, 410);
  assert.equal(new Set(skinsMod.ALL_SKINS.map((skin) => skin.id)).size, 410);
  assert.equal(new Set(skinsMod.ALL_SKINS.map((skin) => skin.name)).size, 410);
  assert.equal(skinsMod.CRATE_LOOT_CATALOGUES.garden.length, 10);
  assert.equal(skinsMod.CRATE_LOOT_CATALOGUES.weather.length, 10);
  assert.equal(skinsMod.CRATE_LOOT_CATALOGUES.toybox.length, 10);
  assert.equal(skinsMod.CRATE_LOOT_CATALOGUES.school.length, 10);
});

test('wave 4: EN and zh names, crate strings and colours match the new crates', () => {
  const { STRINGS } = stringsMod;
  for (const crate of WAVE4) {
    assert.ok(STRINGS.en[`crate.${crate}.name`], `missing EN crate.${crate}.name`);
    assert.ok(STRINGS.zh[`crate.${crate}.name`], `missing ZH crate.${crate}.name`);
    assert.ok(STRINGS.en[`crate.${crate}.desc`], `missing EN crate.${crate}.desc`);
    assert.ok(STRINGS.zh[`crate.${crate}.desc`], `missing ZH crate.${crate}.desc`);
    assert.equal(STRINGS.en[`crate.${crate}.desc`], cratesMod.getCrate(crate).desc);
    assert.ok(Array.from(STRINGS.en[`crate.${crate}.desc`]).length <= 24);
    assert.ok(Array.from(STRINGS.zh[`crate.${crate}.desc`]).length <= 24);
  }
  assert.equal(STRINGS.en['crate.garden.name'], 'GARDEN');
  assert.equal(STRINGS.en['crate.weather.name'], 'WEATHER');
  assert.equal(STRINGS.en['crate.toybox.name'], 'TOYBOX');
  assert.equal(STRINGS.en['crate.school.name'], 'SCHOOL');
  for (const row of cratesMod.CRATE_SKIN_ROWS.filter((row) => WAVE4.includes(row.crate))) {
    const [en, zh] = EXPECTED_NAMES[row.id];
    assert.equal(row.name, en, `${row.id} EN name`);
    assert.equal(STRINGS.en[`skin.${row.id}.name`], en);
    assert.equal(STRINGS.zh[`skin.${row.id}.name`], zh);
    assert.ok(Array.from(en).length <= 14);
    assert.ok(Array.from(zh).length <= 14);
  }
  assert.equal(Object.keys(EXPECTED_NAMES).length, 40);
});

test('wave 4: gate passes 120 live vs 90 new and still catches duplicates and long names', () => {
  const rows = cratesMod.CRATE_SKIN_ROWS;
  const live = rows.filter((row) => LIVE_12.includes(row.crate)).map((row) => ({
    id: row.id,
    name: row.name,
    zhName: stringsMod.STRINGS.zh[`skin.${row.id}.name`],
  }));
  const added = rows.filter((row) => NEW9.includes(row.crate)).map((row) => ({
    id: row.id,
    name: row.name,
    zhName: stringsMod.STRINGS.zh[`skin.${row.id}.name`],
  }));
  assert.equal(live.length, 120);
  assert.equal(added.length, 90);
  const report = gateMod.checkCrateWave3Names(live, added, { requireLiveCount: 120, requireAddedCount: 90 });
  assert.equal(report.ok, true, report.violations.join('\n'));
  assert.equal(report.checkedLive, 120);
  assert.equal(report.checkedNew, 90);

  const cloneEn = { ...added[0], id: 'garden_cloneen', name: live[0].name, zhName: '克隆测试' };
  const cloneZh = { ...added[1], id: 'garden_clonezh', name: 'Fresh Test Name', zhName: live[0].zhName };
  const bad = gateMod.checkCrateWave3Names(live, [...added, cloneEn, cloneZh]);
  assert.equal(bad.ok, false);
  assert.ok(bad.violations.some((v) => v.includes('EN collision with live')));
  assert.ok(bad.violations.some((v) => v.includes('ZH collision with live')));

  const repeat = gateMod.checkCrateWave3Names(live, [...added, { ...added[0], name: 'Other New Name', zhName: '另一个新名字' }]);
  assert.equal(repeat.ok, false);
  assert.ok(repeat.violations.some((v) => v.includes('ID repeat')));

  const longEn = gateMod.checkCrateWave3Names(live, [...added, { id: 'garden_long', name: 'This Name Is Far Too Long', zhName: '名字太长太长太长太长太长' }]);
  assert.equal(longEn.ok, false);
  assert.ok(longEn.violations.some((v) => v.includes('over 14 chars')));
});

test('wave 4: odds, 50/500 costs and refunds stay unchanged and real Secret wins still work', () => {
  assert.deepEqual(lootMod.LOOT_ODDS, { common: 499000, rare: 300000, epic: 150000, legendary: 50000, secret: 1000 });
  assert.equal(lootMod.LOOT_COST, 50);
  assert.equal(lootMod.LOOT_TEN_COST, 500);
  assert.deepEqual(lootMod.DUPLICATE_REFUND, { common: 5, rare: 10, epic: 20, legendary: 40, secret: 50 });
  assert.equal('uncommon' in lootMod.DUPLICATE_REFUND, false);

  for (const crate of WAVE4) {
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crate];
    const ids = new Set(skinsMod.crateSkins(crate).map((skin) => skin.id));
    for (const count of [1, 10]) {
      const result = lootMod.resolveLootOpen({ balance: 1000, owned: [], count, seed: 4242, catalogue });
      assert.equal(result.ok, true, `${crate} ${count}x opens`);
      assert.equal(result.spent, count === 1 ? 50 : 500, `${crate} ${count}x cost`);
      assert.equal(result.results.length, count);
      assert.ok(result.results.every((entry) => ids.has(entry.skinId)), `${crate} drops only its own skins`);
    }
    // Seed 43 is a real Secret roll. New crates map it to their single Epic seal and keep the Secret result.
    const secret = lootMod.resolveLootOpen({ balance: 100, owned: [], count: 1, seed: 43, catalogue });
    assert.equal(secret.ok, true);
    assert.equal(secret.results[0].tier, 'secret', `${crate} real Secret tier`);
    assert.equal(secret.results[0].skinId, cratesMod.CRATE_SECRET_IDS[crate], `${crate} real Secret goes to its seal`);
    // Every non-secret bucket still lands on a valid crate skin.
    const sim = lootMod.simulateLoot(9001, 4000, catalogue);
    assert.equal(sim.total, 4000);
    assert.equal(Object.values(sim.counts).reduce((a, b) => a + b, 0), 4000);
    for (const tier of lootMod.LOOT_TIERS) assert.ok(sim.counts[tier] > 0, `${crate} bucket ${tier} maps to a pool`);
  }
});

test('wave 4: old saves keep every owned skin, new crates start at 0/10, save keys unchanged', () => {
  for (const crate of WAVE4) {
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
    assert.deepEqual(
      first.current.owned.slice().sort(),
      [...old.owned].sort(),
      'old save keeps every owned skin',
    );
    const owned = skinsMod.crateSkins(crate).filter((skin) => first.current.owned.includes(skin.id));
    assert.equal(owned.length, 0, `${crate} starts at 0 / 10`);
    assert.equal(first.current.owned.includes(cratesMod.CRATE_SECRET_IDS[crate]), false, `${crate} seal locked`);
    const afterFirst = storage.getItem('neonDodge.save');
    const second = new saveMod.SaveStore();
    assert.equal(second.current.sparks, 640);
    assert.equal(storage.getItem('neonDodge.save'), afterFirst, 'second load is idempotent');
  }
});

test('wave 4: DEV ALLSKINS grants all 410 skins including the existing extras and Wave 5/6 skins', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  storage.setItem('neonDodge.save', JSON.stringify({ ...saveMod.defaultSave(), sparks: 60, sparksAt: 100, updatedAt: 100 }));
  const result = cheatsMod.applyCheatCode('ALLSKINS');
  assert.equal(result.ok, true);
  assert.match(result.message, /410/);
  const store = new saveMod.SaveStore();
  assert.equal(store.current.owned.length, 410);
  assert.equal(store.current.owned.filter((id) => skinsMod.isSkinId(id)).length, 410);
  for (const crate of WAVE4) {
    for (const skin of skinsMod.crateSkins(crate)) assert.ok(store.current.owned.includes(skin.id), `${skin.id} granted`);
  }
  const info = cheatsMod.CHEAT_CODES.find((entry) => entry.code === 'ALLSKINS');
  assert.match(info.description, /410/);
});

test('wave 4: all 410 skins draw cleanly, animate normal and freeze under Reduce Motion', () => {
  for (const skin of skinsMod.ALL_SKINS) {
    for (const radius of [12, 24, 64]) {
      for (const reducedMotion of [false, true]) {
        const ctx = mockContext();
        charsMod.drawCharacterArt(ctx, skin.character, 1.3, radius, { reducedMotion, runTime: 0.7 });
        assert.ok(ctx.ops.length > 20, `${skin.id} layered art at r=${radius}`);
        for (const op of ctx.ops) {
          for (let i = 1; i < op.length; i++) {
            if (typeof op[i] === 'number') assert.ok(Number.isFinite(op[i]), `${skin.id} finite geometry`);
          }
        }
      }
    }
  }
  for (const crate of WAVE4) {
    for (const skin of skinsMod.crateSkins(crate)) {
      for (const radius of [12, 28, 56]) {
        const a = mockContext();
        const b = mockContext();
        charsMod.drawCharacterArt(a, skin.character, 0.3, radius, { runTime: radius === 28 ? 0.2 : undefined });
        charsMod.drawCharacterArt(b, skin.character, 1.1, radius, { runTime: radius === 28 ? 0.8 : undefined });
        assert.notDeepEqual(a.ops, b.ops, `${skin.id} animates at r=${radius}`);
      }
      const stillA = mockContext();
      const stillB = mockContext();
      charsMod.drawCharacterArt(stillA, skin.character, 0.3, 28, { reducedMotion: true, runTime: 0.2 });
      charsMod.drawCharacterArt(stillB, skin.character, 1.1, 28, { reducedMotion: true, runTime: 0.8 });
      assert.deepEqual(stillA.ops, stillB.ops, `${skin.id} Reduce Motion is a still tile`);
    }
  }
});

test('wave 4: art source has no shadows, additive blends, image APIs or image files; alpha stays calm', async () => {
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
  for (const crate of WAVE4) {
    for (const tier of ['common', 'uncommon', 'epic']) {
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
  // Run effects appear normal and vanish under Reduce Motion.
  const seal = skinsMod.getSkin('garden_gnome');
  const noRun = mockContext();
  const withRun = mockContext();
  charsMod.drawCharacterArt(noRun, seal.character, 0.4, 40, {});
  charsMod.drawCharacterArt(withRun, seal.character, 0.4, 40, { runTime: 0.6 });
  assert.notDeepEqual(noRun.ops, withRun.ops, 'runTime drives run effects normal');
  const reducedNoRun = mockContext();
  const reducedWithRun = mockContext();
  charsMod.drawCharacterArt(reducedNoRun, seal.character, 0.4, 40, { reducedMotion: true });
  charsMod.drawCharacterArt(reducedWithRun, seal.character, 0.4, 40, { reducedMotion: true, runTime: 0.6 });
  assert.deepEqual(reducedNoRun.ops, reducedWithRun.ops, 'Reduce Motion draws no run effects');
});

test('wave 4: Epic seal reveal cues animate normal and stay static under Reduce Motion', () => {
  for (const skinId of wave4Mod.WAVE4_SEAL_SKIN_IDS) {
    assert.equal(wave4Mod.isWave4SecretSkinId(skinId), true);
    assert.equal(wave4Mod.isWave4SecretSkinId('ocean_kraken'), false);
    assert.deepEqual(wave4Mod.WAVE4_SEAL_SKIN_IDS.slice().sort(), ['camping_ranger', 'cinema_oscar', 'clinic_doctor', 'detective_sleuth', 'garden_gnome', 'ninja_master', 'school_honor', 'toybox_king', 'weather_thunder']);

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

test('wave 4: crate list markup and page copy include all 41 crates', async () => {
  const html = await readFile('index.html', 'utf8');
  const collectionSrc = await readFile('src/ui/collection.ts', 'utf8');
  assert.ok(html.includes('41 THEMED CRATES · 410 CHARACTERS'));
  assert.ok(html.includes('0 / 410 CRATE SKINS OWNED'));
  assert.ok(html.includes('id="collection-crate-filters"'));
  assert.ok(html.includes('Collected 0 of 0'));
  assert.ok(collectionSrc.includes('tile.dataset.tier = item.tier'), 'tiles expose their live tier');
  assert.ok(collectionSrc.includes('for (const crate of CRATES)'), 'crate chips are built from live CRATES');
  for (const crate of NEW9) {
    assert.ok(cratesMod.CRATES.some((entry) => entry.id === crate), `${crate} live crate`);
    assert.ok(collectionSrc.includes('for (const crate of CRATES)'), `${crate} collection chip comes from live CRATES`);
  }
  const lootUi = await readFile('src/ui/loot.ts', 'utf8');
  assert.equal(lootUi.includes('CRATE_ICONS'), false, 'grid tiles use no icon art');
});
