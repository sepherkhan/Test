import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let halfway;
let levels;
let strings;
let GameEngine;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-practice-halfway-'));
  const out = path.join(tempDir, 'halfway.mjs');
  await build({
    stdin: {
      contents: `
        export * as halfway from './src/game/halfwayPractice.ts';
        export * as levels from './src/game/levels.ts';
        export * as strings from './src/game/strings.ts';
        export { GameEngine } from './src/game/engine.ts';
      `,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    outfile: out,
    logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(out).href);
  halfway = mod.halfway;
  levels = mod.levels;
  strings = mod.strings;
  GameEngine = mod.GameEngine;
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const ctl = { axis: 0, dragTargetX: null, snap: false };

function reset(level, startTime) {
  const engine = new GameEngine({ reducedMotion: true, onEvent: () => {} });
  engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(level), false, startTime);
  return engine;
}

test('halfway time is floor((30 + L) / 2) and boss spawn uses normal time or start + 1', () => {
  assert.equal(halfway.halfwayTimeSeconds(1), 15);
  assert.equal(halfway.halfwayTimeSeconds(15), 22);
  assert.equal(halfway.halfwayTimeSeconds(30), 30);
  assert.equal(halfway.halfwayTimeSeconds(45), 37);
  assert.equal(halfway.halfwayTimeSeconds(60), 45);
  assert.equal(halfway.halfwayTimeSeconds(70), 50);
  assert.equal(halfway.halfwayTimeSeconds(75), 52);
  assert.equal(halfway.halfwayTimeSeconds(100), 65);
  assert.equal(halfway.halfwayTimeSeconds(1), Math.floor((30 + 1) / 2));
  assert.equal(halfway.halfwayBossSpawnTime(22, 27), 27);
  assert.equal(halfway.halfwayBossSpawnTime(30, 42), 42);
  assert.equal(halfway.halfwayBossSpawnTime(37, 1), 38);
  assert.equal(halfway.halfwayBossSpawnTime(45, 1), 46);
  assert.equal(halfway.halfwayBossSpawnTime(52, 0), 53);
  const cleared = new Set([1, 45]);
  assert.equal(halfway.halfwayPracticeAvailable(cleared, 1), true);
  assert.equal(halfway.halfwayPracticeAvailable(cleared, 2), false);
});

test('halfway strings are exact in EN and zh', () => {
  assert.equal(strings.t('practice.halfway', 'en'), 'From halfway');
  assert.equal(strings.t('practice.noRewards', 'en'), 'Practice, no rewards');
  assert.equal(strings.t('practice.halfway', 'zh'), '从中点开始');
  assert.equal(strings.t('practice.noRewards', 'zh'), '练习模式，无奖励');
});

test('normal campaign half-way start is at the normal position with no early spawns', () => {
  const engine = reset(1, 15);
  assert.equal(engine.time, 15);
  assert.equal(engine.score, 0);
  assert.equal(engine.player.x, 500);
  assert.equal(engine.player.y, 850);
  assert.equal(engine.obstacles.length, 0);
  assert.equal(engine.pickups.length, 0);
  engine.update(0.7, ctl);
  assert.equal(engine.obstacles.length, 0);
  engine.update(0.2, ctl);
  assert.ok(engine.time > 15.8 && engine.time < 16);
  assert.ok(engine.obstacles.length > 0);
});

test('late campaign half-way start spawns only at or after the start time and skips L70 t=45 wall', () => {
  const engine = reset(70, 50);
  assert.equal(engine.time, 50);
  for (let i = 0; i < 30; i++) engine.update(0.1, ctl);
  assert.ok(engine.time > 52.9 && engine.time < 53.1);
  assert.ok(engine.spawnLog.length > 0);
  assert.ok(engine.spawnLog.every((entry) => entry.time >= 50 - 1e-9));
  assert.equal(engine.spawnLog.some((entry) => entry.kind === 'EXTRA'), false);
});

test('boss levels start at full health; L45/60/75 bosses appear 1 s after half-way', () => {
  const boss3 = reset(45, 37);
  assert.equal(boss3.time, 37);
  assert.equal(boss3.boss3Info.pips, 0);
  assert.equal(boss3.boss3Info.totalPips, 36);
  assert.equal(boss3.boss3Info.nextWaveAt, 38);
  boss3.update(0.5, ctl);
  assert.equal(boss3.boss3Info.wavesSpawned, 0);
  boss3.update(0.6, ctl);
  assert.ok(boss3.boss3Info.wavesSpawned > 0);

  const boss4 = reset(60, 45);
  assert.equal(boss4.time, 45);
  assert.equal(boss4.boss4Info.pips, 0);
  assert.equal(boss4.boss4Info.totalPips, 45);
  assert.equal(boss4.boss4Info.nextGateAt, 46);
  boss4.update(0.5, ctl);
  assert.equal(boss4.boss4Info.wavesSpawned, 0);
  boss4.update(0.6, ctl);
  assert.ok(boss4.boss4Info.wavesSpawned > 0);

  const boss5 = reset(75, 52);
  assert.equal(boss5.time, 52);
  assert.equal(boss5.boss5Info.pips, 0);
  assert.equal(boss5.boss5Info.totalPips, 48);
  assert.equal(boss5.boss5Info.nextBeatAt, 53);
  boss5.update(0.5, ctl);
  assert.equal(boss5.boss5Info.activeKind, null);
  boss5.update(0.6, ctl);
  assert.notEqual(boss5.boss5Info.activeKind, null);
});

test('gauntlet boss levels keep their normal spawn time after a half-way start', () => {
  const l15 = reset(15, 22);
  assert.equal(l15.time, 22);
  assert.equal(l15.gauntletInfo.start, 27);
  assert.equal(l15.gauntletInfo.wave, 0);
  const l30 = reset(30, 30);
  assert.equal(l30.time, 30);
  assert.equal(l30.gauntletInfo.start, 42);
  assert.equal(l30.gauntletInfo.wave, 0);
});
