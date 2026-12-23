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
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-pickleball-'));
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

const PICKLEBALL = ['pickleball'];
const WAVE4 = ['garden', 'weather', 'toybox', 'school'];
const WAVE5 = ['camping', 'cinema', 'ninja', 'clinic', 'detective'];
const NEW_WAVE5 = ['deep_sea', 'big_top', 'robot_lab', 'pirate_crew', 'frost', 'dino_park', 'bloom', 'ghosts', 'spellbook'];
const WAVE6 = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
const ALL_CRATES = [
  'spaceship',
  'animal',
  'alien',
  'car',
  'christmas',
  'sports',
  'food',
  'music',
  'fantasy',
  'robot',
  'ocean',
  'dinosaur',
  ...PICKLEBALL,
  ...WAVE4,
  ...WAVE5,
  ...NEW_WAVE5,
  ...WAVE6,
];

const EXPECTED = {
  pickleball_paddle: ['Paddle Pal', '球拍伙伴', 'common'],
  pickleball_dinkdot: ['Dink Dot', '轻击圆点', 'common'],
  pickleball_netnewbie: ['Net Newbie', '球网新手', 'common'],
  pickleball_kitchenkeeper: ['Kitchen Keeper', '厨房守卫', 'rare'],
  pickleball_servestar: ['Serve Star', '发球星星', 'rare'],
  pickleball_rallyduo: ['Rally Duo', '对打双拍', 'epic'],
  pickleball_smashslice: ['Smash Slice', '扣杀切片', 'epic'],
  pickleball_courtcrown: ['Court Crown', '球场王冠', 'legendary'],
  pickleball_picklepower: ['Pickle Power', '酸瓜能量', 'legendary'],
  pickleball_dinklegend: ['Dink Legend', '轻击传奇', 'secret'],
};

const EXPECTED_PALETTES = {
  pickleball_paddle: ['#B7F23A', '#5E9C1C', '#E9FF9A', '#1E88E5', '#FF7A1A'],
  pickleball_dinkdot: ['#FFE14D', '#D19A16', '#FFF6B8', '#1FA38A', '#FFB000'],
  pickleball_netnewbie: ['#6ED6FF', '#2C7FB8', '#C9F2FF', '#FF7A1A', '#4FB7FF'],
  pickleball_kitchenkeeper: ['#FF8A3D', '#B84914', '#FFC28F', '#2A9DFF', '#FFB000'],
  pickleball_servestar: ['#FFD24A', '#C58B00', '#FFF3B0', '#2F8FFF', '#FFD24A'],
  pickleball_rallyduo: ['#2F8FFF', '#164C9E', '#A6D4FF', '#FF5CA8', '#2F8FFF'],
  pickleball_smashslice: ['#7ED957', '#3A8F2A', '#D8FFB0', '#FF5C7A', '#FF8A3D'],
  pickleball_courtcrown: ['#FFD24A', '#B88600', '#FFF4B8', '#2F8FFF', '#FFD24A'],
  pickleball_picklepower: ['#58D68D', '#1E7A45', '#B8F5CF', '#FF8A3D', '#9BE22D'],
  pickleball_dinklegend: ['#FFD24A', '#B88600', '#FFF6C2', '#9BE22D', '#FFD24A'],
};

test('pickleball: name gate passes 10 new names against 400 existing and catches collisions', () => {
  const rows = cratesMod.CRATE_SKIN_ROWS;
  const toGate = (row) => ({
    id: row.id,
    name: row.name,
    zhName: stringsMod.STRINGS.zh[`skin.${row.id}.name`],
  });
  const live = rows.filter((row) => !PICKLEBALL.includes(row.crate)).map(toGate);
  const added = rows.filter((row) => PICKLEBALL.includes(row.crate)).map(toGate);
  const report = gateMod.checkCrateWave3Names(live, added, { requireLiveCount: 400, requireAddedCount: 10 });
  assert.equal(report.ok, true, report.violations.join('\n'));
  assert.equal(report.checkedLive, 400);
  assert.equal(report.checkedNew, 10);
  for (const row of added) {
    assert.ok(Array.from(row.name).length <= 14, `${row.id} EN name fits 14 chars`);
    assert.ok(Array.from(row.zhName).length <= 14, `${row.id} ZH name fits 14 chars`);
  }
  const clone = { ...added[0], id: 'pickleball_clone', name: live[0].name };
  const zhClone = { ...added[1], id: 'pickleball_zhclone', zhName: live[0].zhName };
  const bad = gateMod.checkCrateWave3Names(live, [...added, clone, zhClone]);
  assert.equal(bad.ok, false);
  assert.ok(bad.violations.some((v) => v.includes('EN collision with live')));
  assert.ok(bad.violations.some((v) => v.includes('ZH collision with live')));
});

test('pickleball: crate 13, ids, tiers, names, palettes, forms and secret match the spec', () => {
  assert.deepEqual(cratesMod.CRATES.map((crate) => crate.id), ALL_CRATES);
  assert.deepEqual(cratesMod.CRATE_WAVE4_IDS, [...PICKLEBALL, ...WAVE4]);
  assert.equal(cratesMod.CRATES.length, 41);
  assert.equal(Object.keys(cratesMod.CRATE_SECRET_IDS).length, 24);
  assert.equal(cratesMod.CRATE_SECRET_IDS.pickleball, 'pickleball_dinklegend');

  const rows = cratesMod.skinsInCrate('pickleball');
  assert.equal(rows.length, 10);
  assert.deepEqual(
    rows.map((row) => row.tier),
    ['common', 'common', 'common', 'rare', 'rare', 'epic', 'epic', 'legendary', 'legendary', 'secret'],
  );
  assert.equal(new Set(rows.map((row) => row.form)).size, 10, '10 unique forms');
  for (const row of rows) {
    const [en, zh, tier] = EXPECTED[row.id];
    assert.ok(row.id.startsWith('pickleball_'), `${row.id} prefix`);
    assert.equal(row.name, en);
    assert.equal(row.tier, tier);
    assert.equal(stringsMod.STRINGS.en[`skin.${row.id}.name`], en);
    assert.equal(stringsMod.STRINGS.zh[`skin.${row.id}.name`], zh);
    assert.deepEqual([...row.palette], EXPECTED_PALETTES[row.id], `${row.id} palette body/shade/light/accent/glow`);
  }
  assert.deepEqual(Object.keys(EXPECTED).sort(), rows.map((row) => row.id).sort());
});

test('pickleball: crate strings and collection filter are wired', async () => {
  const { STRINGS } = stringsMod;
  assert.equal(STRINGS.en['crate.pickleball.name'], 'PICKLEBALL');
  assert.equal(STRINGS.zh['crate.pickleball.name'], '匹克球宝箱');
  assert.equal(STRINGS.en['crate.pickleball.desc'], 'Pickleball pals. One dink legend.');
  assert.equal(STRINGS.zh['crate.pickleball.desc'], '匹克球伙伴，藏着轻击传奇。');
  assert.equal(cratesMod.getCrate('pickleball').name, 'PICKLEBALL');
  assert.equal(cratesMod.getCrate('pickleball').desc, 'Pickleball pals. One dink legend.');
  assert.equal(cratesMod.getCrate('pickleball').color, '#9BE22D');
  assert.equal(cratesMod.getCrate('pickleball').glow, '155,226,45');

  const html = await readFile('index.html', 'utf8');
  const collectionSrc = await readFile('src/ui/collection.ts', 'utf8');
  assert.ok(html.includes('id="collection-crate-filters"'));
  assert.ok(html.includes('id="collection-count"'));
  assert.ok(html.includes('Collected 0 of 0'));
  assert.ok(collectionSrc.includes('for (const crate of CRATES)'), 'crate chips are built from live CRATES');
  assert.ok(collectionSrc.includes('COLLECTION_SKINS'), 'collection uses the live skin catalogue');
  assert.ok(html.includes('41 THEMED CRATES · 410 CHARACTERS'));
  assert.ok(html.includes('0 / 410 CRATE SKINS OWNED'));
  const lootSrc = await readFile('src/ui/loot.ts', 'utf8');
  assert.equal(lootSrc.includes('CRATE_ICONS'), false, 'grid tiles use generated character art, not icon badges');
  const revealSrc = await readFile('src/ui/crateWave3Reveal.ts', 'utf8');
  assert.ok(revealSrc.includes("transitionDelay = '0.3s'"), 'Dink Legend name fades in at 0.3 s');
});

test('pickleball: costs 50/500 and odds match across all 41 crates', () => {
  assert.equal(lootMod.LOOT_COST, 50);
  assert.equal(lootMod.LOOT_TEN_COST, 500);
  assert.deepEqual(lootMod.LOOT_ODDS, { common: 499000, rare: 300000, epic: 150000, legendary: 50000, secret: 1000 });
  for (const crate of ALL_CRATES) {
    const catalogue = skinsMod.CRATE_LOOT_CATALOGUES[crate];
    assert.equal(catalogue.length, 10, `${crate} catalogue has 10 skins`);
    for (const count of [1, 10]) {
      const result = lootMod.resolveLootOpen({ balance: 1000, owned: [], count, seed: 4242, catalogue });
      assert.equal(result.ok, true);
      assert.equal(result.spent, count === 1 ? 50 : 500, `${crate} ${count}x cost`);
    }
  }
});

test('pickleball: old saves get PICKLEBALL at 0/10 with no free SPARKS and migration is idempotent', () => {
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
  const owned = skinsMod.crateSkins('pickleball').filter((skin) => first.current.owned.includes(skin.id));
  assert.equal(owned.length, 0, 'PICKLEBALL starts at 0 / 10');
  assert.equal(first.current.owned.includes('pickleball_dinklegend'), false, 'secret not owned');
  const afterFirst = storage.getItem('neonDodge.save');
  const second = new saveMod.SaveStore();
  assert.equal(second.current.sparks, 640);
  assert.equal(second.current.owned.includes('pickleball_dinklegend'), false);
  assert.equal(storage.getItem('neonDodge.save'), afterFirst, 'second load does not rewrite the save');
});

test('pickleball: DEV ALLSKINS owns all 410 skins and 24 seals', () => {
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
  assert.ok(store.current.owned.includes('pickleball_dinklegend'));
  assert.equal(store.current.sparks, 60, 'ALLSKINS does not add SPARKS');
  const info = cheatsMod.CHEAT_CODES.find((entry) => entry.code === 'ALLSKINS');
  assert.match(info.description, /410/);
});

test('pickleball: all 10 skins draw at 48 px icon (r=24), 56 px base (r=28) and big sizes, normal and Reduce Motion', () => {
  for (const skin of skinsMod.crateSkins('pickleball')) {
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
});

test('pickleball: art source has no shadowBlur, no additive composites, no images and alpha <= 25%', async () => {
  const artSource = await readFile('src/game/charactersWave4.ts', 'utf8');
  const source = artSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/\bshadowBlur\b|\bshadowColor\b|\bshadowOffset/.test(source), false, 'no shadow');
  assert.equal(/globalCompositeOperation/.test(source), false, 'no additive composite');
  assert.equal(/\bnew\s+Image\b|drawImage\s*\(|createImageBitmap|\.src\s*=|fetch\s*\(/.test(source), false, 'no image requests');
  assert.equal(/\.(png|jpe?g|webp|gif|avif|svg)\b/i.test(source), false, 'no image files');
  assert.equal(/\b(lighter|screen|overlay)\b/.test(source), false, 'no additive blend words');
  for (const match of artSource.matchAll(/globalAlpha\s*=\s*([0-9.]+)/g)) {
    assert.ok(Number(match[1]) <= 0.25, `globalAlpha ${match[1]} must stay at 25% or less`);
  }
  for (const skin of skinsMod.crateSkins('pickleball')) {
    for (const reducedMotion of [false, true]) {
      const ctx = mockContext();
      charsMod.drawCharacterArt(ctx, skin.character, 0.9, 28, { reducedMotion, runTime: 0.6 });
      const paints = ctx.ops.filter((op) => op[0] === 'fill' || op[0] === 'stroke');
      assert.ok(paints.length > 10, `${skin.id} paints layers`);
      for (const paint of paints) {
        assert.ok(paint[1] === 1 || paint[1] <= 0.25, `${skin.id} paint alpha ${paint[1]} is opaque or <= 25%`);
        assert.equal(paint[2], 'source-over', `${skin.id} uses source-over only`);
      }
    }
  }
});

test('pickleball: all 10 skins animate over time normal and freeze under Reduce Motion', () => {
  for (const skin of skinsMod.crateSkins('pickleball')) {
    for (const radius of [12, 24, 28, 56]) {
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
});

test('pickleball: Dink Legend tile, run effect and Secret reveal cues match the spec', () => {
  const secret = skinsMod.getSkin('pickleball_dinklegend');
  assert.equal(secret.character.tier, 'secret');
  assert.equal(wave4Mod.WAVE4_CRATE_IDS[0], 'pickleball');
  assert.deepEqual([...wave4Mod.WAVE4_SECRET_SKIN_IDS], ['pickleball_dinklegend']);
  assert.equal(wave4Mod.isWave4SecretSkinId('pickleball_dinklegend'), true);
  assert.equal(wave4Mod.isWave4SecretSkinId('robot_core'), false);

  const tileA = mockContext();
  const tileB = mockContext();
  charsMod.drawCharacterArt(tileA, secret.character, 0.4, 28);
  charsMod.drawCharacterArt(tileB, secret.character, 1.2, 28);
  assert.notDeepEqual(tileA.ops, tileB.ops, 'secret tile animates');
  const stillA = mockContext();
  const stillB = mockContext();
  charsMod.drawCharacterArt(stillA, secret.character, 0.4, 28, { reducedMotion: true });
  charsMod.drawCharacterArt(stillB, secret.character, 1.2, 28, { reducedMotion: true });
  assert.deepEqual(stillA.ops, stillB.ops, 'secret Reduce Motion is still');

  const noRun = mockContext();
  const withRun = mockContext();
  charsMod.drawCharacterArt(noRun, secret.character, 0.4, 28, {});
  charsMod.drawCharacterArt(withRun, secret.character, 0.4, 28, { runTime: 0.6 });
  assert.notDeepEqual(noRun.ops, withRun.ops, 'runTime drives run effects normal');
  const reducedNoRun = mockContext();
  const reducedWithRun = mockContext();
  charsMod.drawCharacterArt(reducedNoRun, secret.character, 0.4, 28, { reducedMotion: true });
  charsMod.drawCharacterArt(reducedWithRun, secret.character, 0.4, 28, { reducedMotion: true, runTime: 0.6 });
  assert.deepEqual(reducedNoRun.ops, reducedWithRun.ops, 'Reduce Motion draws no run effects');

  const a = mockContext();
  const b = mockContext();
  const c = mockContext();
  wave4Mod.drawWave4SecretReveal(a, 'pickleball_dinklegend', 60, 0, false);
  wave4Mod.drawWave4SecretReveal(b, 'pickleball_dinklegend', 60, 0.25, false);
  wave4Mod.drawWave4SecretReveal(c, 'pickleball_dinklegend', 60, 0.7, false);
  assert.notDeepEqual(a.ops, b.ops, 'reveal animates');
  assert.notDeepEqual(b.ops, c.ops, 'reveal keeps animating');
  const scaleAtStart = a.ops.find((op) => op[0] === 'scale');
  assert.ok(scaleAtStart && Math.abs(scaleAtStart[1] - 0.92) < 1e-6, 'tile starts at 0.92 scale');
  const full = mockContext();
  wave4Mod.drawWave4SecretReveal(full, 'pickleball_dinklegend', 60, 0.5, false);
  const scaleAtHalf = full.ops.find((op) => op[0] === 'scale');
  assert.ok(scaleAtHalf && Math.abs(scaleAtHalf[1] - 1) < 1e-6, 'tile reaches 1.0 scale');

  const stillRevealA = mockContext();
  const stillRevealB = mockContext();
  wave4Mod.drawWave4SecretReveal(stillRevealA, 'pickleball_dinklegend', 60, 0, true);
  wave4Mod.drawWave4SecretReveal(stillRevealB, 'pickleball_dinklegend', 60, 1.4, true);
  assert.deepEqual(stillRevealA.ops, stillRevealB.ops, 'Reduce Motion reveal is static');

  for (const ctx of [a, b, c, full, stillRevealA]) {
    const paints = ctx.ops.filter((op) => op[0] === 'fill' || op[0] === 'stroke');
    assert.ok(paints.length > 10);
    for (const paint of paints) {
      assert.ok(paint[1] === 1 || paint[1] <= 0.25, `reveal alpha ${paint[1]} <= 25% or opaque`);
      assert.equal(paint[2], 'source-over', 'reveal uses source-over only');
    }
    assert.equal(ctx.ops.filter((op) => op[0] === 'globalCompositeOperation').length, 0, '0 additive draws');
  }
});
