import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let configMod;
let charsMod;
let skinsMod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-pass-d-'));
  for (const [name, entry] of [
    ['config', 'src/game/config.ts'],
    ['chars', 'src/game/characters.ts'],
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
    const mod = await import(pathToFileURL(outfile).href);
    if (name === 'config') configMod = mod;
    else if (name === 'chars') charsMod = mod;
    else skinsMod = mod;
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

test('FREEZE power-up is gone from power config while micro freeze juice stays', () => {
  const { POWER, FEEL } = configMod;
  assert.equal('freeze' in POWER.weights, false);
  assert.equal('freezeDuration' in POWER, false);
  assert.equal(Object.keys(POWER.weights).length, 6);
  assert.equal(Object.values(POWER.weights).reduce((a, b) => a + b, 0), 100);
  assert.ok(FEEL.powerFreezeMs > 0, 'micro-pause juice remains');
  assert.ok(FEEL.bombFreezeMs > 0);
});

test('all 220 crate characters draw cleanly at 48 px icon size and big preview size', () => {
  assert.equal(skinsMod.CRATE_SKINS.length, 220);
  for (const skin of skinsMod.CRATE_SKINS) {
    for (const radius of [12, 24, 64, 160]) {
      for (const reducedMotion of [false, true]) {
        const ctx = mockContext();
        charsMod.drawCharacterArt(ctx, skin.character, 1.37, radius, { reducedMotion });
        assert.ok(ctx.ops.length > 20, `${skin.id} drew layered art at r=${radius}`);
        for (const op of ctx.ops) {
          for (let i = 1; i < op.length; i++) {
            assert.ok(Number.isFinite(op[i]), `${skin.id} produced finite geometry`);
          }
        }
      }
    }
  }
});

test('Reduce Motion freezes idle transforms; normal mode animates', () => {
  const skin = skinsMod.getSkin('animal-tabby-cat');
  const animatedA = mockContext();
  const animatedB = mockContext();
  charsMod.drawCharacterArt(animatedA, skin.character, 0.2, 32);
  charsMod.drawCharacterArt(animatedB, skin.character, 0.9, 32);
  assert.notDeepEqual(animatedA.ops, animatedB.ops, 'idle animation changes with time');

  const stillA = mockContext();
  const stillB = mockContext();
  charsMod.drawCharacterArt(stillA, skin.character, 0.2, 32, { reducedMotion: true });
  charsMod.drawCharacterArt(stillB, skin.character, 0.9, 32, { reducedMotion: true });
  assert.deepEqual(stillA.ops, stillB.ops, 'Reduce Motion keeps a clean still frame');
});

test('secret characters draw extra effect layers and particles', () => {
  const common = skinsMod.getSkin('ship-starhopper');
  const secret = skinsMod.getSkin('ship-void-star');
  const commonCtx = mockContext();
  const secretCtx = mockContext();
  charsMod.drawCharacterArt(commonCtx, common.character, 2.1, 64);
  charsMod.drawCharacterArt(secretCtx, secret.character, 2.1, 64);
  assert.ok(secretCtx.ops.length > commonCtx.ops.length, 'secret path has more effects and particles');
  assert.ok(secret.character.effects.includes('blackhole'));
  assert.ok(secret.character.effects.includes('sparkle'));
  assert.equal(skinsMod.getSkin('xmas-santa').character.form, 'santa');
});

test('shop and UI no longer expose the premium crate, old box pool or FREEZE power pill', async () => {
  const html = await readFile(path.resolve('index.html'), 'utf8');
  assert.equal(/power-freeze|FULL FREEZE|OPEN PREMIUM|PREMIUM CRATE/i.test(html), false);
  assert.ok(html.includes('22 THEMED CRATES'));
  assert.ok(html.includes('220 CHARACTERS'));
  assert.ok(html.includes('OPEN 10 = 500 SPARKS'));
  assert.ok(html.includes('10 THEMED CRATES') === false);
  assert.ok(html.includes('12 crates') === false);
  const lootUi = await readFile(path.resolve('src/ui/loot.ts'), 'utf8');
  assert.equal(/premium|pity/i.test(lootUi), false, 'loot UI has no premium/pity code');
  const game = await readFile(path.resolve('src/game/game.ts'), 'utf8');
  assert.equal(/power-freeze/i.test(game), false, 'game has no FREEZE power sound or pill references');
  const engine = await readFile(path.resolve('src/game/engine.ts'), 'utf8');
  assert.equal(/case 'freeze'|power === 'freeze'|freeze: 0/.test(engine), false, 'engine has no FREEZE power logic');
});
