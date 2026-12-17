import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let juice;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-juice-pass-'));
  const outfile = path.join(tempDir, 'juice.mjs');
  await build({
    entryPoints: [path.resolve('src/game/juice.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile,
    logLevel: 'silent',
  });
  juice = await import(pathToFileURL(outfile).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

test('juice pass palette uses cyan, pink, violet and amber with no red hues', () => {
  assert.deepEqual([...juice.JUICE_PALETTE], ['53,242,255', '255,62,165', '179,136,255', '255,211,77']);
  assert.equal(juice.CONFETTI_PALETTE, juice.JUICE_PALETTE);
  for (const rgb of [...juice.JUICE_PALETTE, juice.JUICE_PASS.flash.rgb]) {
    assert.equal(juice.isRedHue(rgb), false, `${rgb} must not be red`);
  }
  assert.equal(juice.isRedHue('255,45,85'), true);
  assert.equal(juice.isRedHue('255,0,0'), true);
});

test('hit-stop helper clamps to 45-70 ms and confetti stays capped under 60 / 1.2 s', () => {
  for (const kind of ['death', 'boss']) {
    const ms = juice.hitStopMs(kind);
    assert.ok(ms >= 45 && ms <= 70, `${kind} hit-stop ${ms} ms inside 45-70`);
  }
  assert.equal(juice.hitStopMs('death', 1), 45);
  assert.equal(juice.hitStopMs('boss', 500), 70);
  assert.equal(juice.JUICE_CONFETTI_MAX, 60);
  assert.ok(juice.JUICE_PASS.confetti.maxLife < 1.2);
  for (const kind of ['clear', 'newBest', 'achievement']) {
    assert.ok(juice.confettiCount(kind) <= 60);
  }
});

test('juice pass helpers use no DOM timers and have no external dependency', async () => {
  const source = await readFile(path.resolve('src/game/juice.ts'), 'utf8');
  assert.equal(/\bsetTimeout\b|\bsetInterval\b/.test(source), false);
  const pkg = JSON.parse(await readFile(path.resolve('package.json'), 'utf8'));
  assert.equal(pkg.dependencies && Object.keys(pkg.dependencies).some((k) => /canvas|confetti|particle|gsap/i.test(k)), false);
});
