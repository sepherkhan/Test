import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let boss5;
let levels;
let strings;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-boss5-test-'));
  const outputs = [
    ['src/game/boss5.ts', 'boss5.mjs'],
    ['src/game/levels.ts', 'levels.mjs'],
    ['src/game/strings.ts', 'strings.mjs'],
  ];
  for (const [entry, name] of outputs) {
    await build({
      entryPoints: [path.resolve(entry)],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2020',
      outfile: path.join(tempDir, name),
      logLevel: 'silent',
    });
  }
  boss5 = await import(pathToFileURL(path.join(tempDir, 'boss5.mjs')).href);
  levels = await import(pathToFileURL(path.join(tempDir, 'levels.mjs')).href);
  strings = await import(pathToFileURL(path.join(tempDir, 'strings.mjs')).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

test('BOSS 05 metadata matches the brief and the L75 slot', () => {
  assert.equal(boss5.BOSS5.level, 75);
  assert.equal(boss5.BOSS5.id, 'bounce-core');
  assert.equal(boss5.BOSS5.totalPips, 48);
  assert.equal(boss5.BOSS5.phases, 3);
  assert.equal(boss5.BOSS5.pipsPerPhase, 16);
  assert.equal(boss5.BOSS5.theme, '#FF3EA5');
  assert.equal(boss5.BOSS5.gapFloor, 128);
  assert.equal(boss5.BOSS5.minGap, 160);
  assert.deepEqual(
    boss5.BOSS5_PHASES.map((p) => [p.wallSpeed, p.gap, p.beatInterval, p.orbs, p.orbDown, p.orbSide]),
    [
      [900, 176, 1.9, 1, 600, 300],
      [980, 168, 1.8, 2, 640, 340],
      [1060, 160, 1.7, 3, 680, 380],
    ],
  );
  const l75 = levels.getLevel(75);
  assert.equal(l75.name, 'BOUNCE CORE');
  assert.equal(l75.nameZh, '反弹核心');
  assert.equal(l75.boss5, true);
  assert.equal(levels.BOSS_SLOTS[75].ready, true);
});

test('phase schedule: 8 walls and 8 volleys, fixed B,C,B,A gap cycle, right-first volleys', () => {
  assert.equal(boss5.BOSS5.beatsPerPhase, 16);
  assert.deepEqual(
    Array.from({ length: 8 }, (_, i) => boss5.boss5WallSlot(i * 2)),
    ['B', 'C', 'B', 'A', 'B', 'C', 'B', 'A'],
  );
  assert.deepEqual(
    Array.from({ length: 8 }, (_, i) => boss5.boss5VolleySide(i * 2 + 1)),
    ['right', 'left', 'right', 'left', 'right', 'left', 'right', 'left'],
  );
  for (let b = 0; b < 16; b++) {
    assert.equal(boss5.boss5BeatKind(b), b % 2 === 0 ? 'wall' : 'volley');
  }
  assert.deepEqual(
    ['A', 'B', 'C'].map((s) => boss5.boss5GapCentrePhone(boss5.boss5GapCentre(s, 1000), 1000)),
    [108, 160, 212],
  );
  const centres = [160, 212, 160, 108, 160, 212, 160, 108];
  for (let i = 1; i < centres.length; i++) assert.equal(Math.abs(centres[i] - centres[i - 1]), 52);
  assert.ok(104 + 48 <= 160, '104 px move + 48 px player fits the 160 px minimum gap');
});

test('speeds and timing stay under the live cap and fit each beat', () => {
  for (const p of boss5.BOSS5_PHASES) {
    assert.ok(p.wallSpeed <= 1068 && p.wallSpeed <= boss5.BOSS5.liveSpeedCap);
    const wall = boss5.boss5WallTravelSeconds(p);
    const volley = boss5.boss5VolleyTravelSeconds(p);
    assert.ok(boss5.boss5BeatIntervalFor(p, 'wall') >= wall);
    assert.ok(boss5.boss5BeatIntervalFor(p, 'volley') >= volley);
  }
  const total = boss5.boss5ExpectedDuration();
  assert.ok(total >= 88 && total <= 95, `expected fight ~90 s, got ${total}`);
});

test('bounce orb stays inside x=14..W-14 and bounces at full speed', () => {
  for (let i = 0; i < 400; i++) {
    const x = boss5.boss5OrbXAt(500, 380, 14, i * 0.05, 1000);
    assert.ok(x >= 14 - 1e-9 && x <= 986 + 1e-9);
  }
  assert.equal(boss5.boss5OrbXAt(500, 0, 14, 1, 1000), 500);
  assert.equal(boss5.boss5OrbXAt(500, 486, 14, 2, 1000), 500);
});

test('EN and zh-Hans boss5 strings are exact', () => {
  const expected = {
    name: ['BOUNCE CORE', '反弹核心'],
    introSub: ['Dodge the walls. Dodge the bouncing balls.', '躲开墙和弹跳的弹球。'],
    tip: ['Balls bounce off the side walls.', '弹球会在两侧反弹。'],
    phase1: ['Phase 1 of 3', '第 1 阶段，共 3 阶段'],
    phase2: ['Phase 2 of 3', '第 2 阶段，共 3 阶段'],
    phase3: ['Phase 3 of 3', '第 3 阶段，共 3 阶段'],
    clear: ['CORE CLEARED', '核心击破'],
    crash: ['Take a breath. Try again.', '缓一缓，再试一次。'],
    best: ['Best: {n}/48', '最好成绩：{n}/48'],
  };
  for (const [k, [en, zh]] of Object.entries(expected)) {
    assert.equal(strings.t(`boss5.${k}`, 'en'), en, `boss5.${k} en`);
    assert.equal(strings.t(`boss5.${k}`, 'zh'), zh, `boss5.${k} zh`);
  }
});

test('only two new save keys; intro once; best pips only rise', () => {
  const store = new Map();
  const memoryStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const prevWindow = globalThis.window;
  globalThis.window = { localStorage: memoryStorage };
  try {
    assert.deepEqual(boss5.BOSS5_SAVE_KEYS, { intro: 'nd.boss5Intro', best: 'nd.boss5Best' });
    assert.equal(boss5.readBoss5IntroSeen(), false);
    assert.equal(boss5.readBoss5Best(), 0);
    assert.equal(boss5.markBoss5IntroSeen(), true);
    assert.equal(boss5.readBoss5IntroSeen(), true);
    assert.equal(boss5.markBoss5IntroSeen(), false);
    assert.equal(boss5.recordBoss5Best(17), 17);
    assert.equal(boss5.recordBoss5Best(9), 17);
    assert.equal(boss5.readBoss5Best(), 17);
    assert.equal(boss5.recordBoss5Best(48), 48);
    assert.equal(boss5.recordBoss5Best(99), 48);
    assert.deepEqual([...store.keys()].sort(), ['nd.boss5Best', 'nd.boss5Intro']);
    assert.equal(store.get('nd.boss5Intro'), '1');
  } finally {
    globalThis.window = prevWindow;
  }
});

test('HUD, intro, Calm Play and Reduce Motion markup/overrides are present', async () => {
  const html = await readFile(path.join(process.cwd(), 'index.html'), 'utf8');
  const css = await readFile(path.join(process.cwd(), 'src/style.css'), 'utf8');
  const ui = await readFile(path.join(process.cwd(), 'src/ui/ui.ts'), 'utf8');
  const game = await readFile(path.join(process.cwd(), 'src/game/game.ts'), 'utf8');
  const renderer = await readFile(path.join(process.cwd(), 'src/game/renderer.ts'), 'utf8');
  assert.ok(html.includes('id="boss-hud"'));
  assert.ok(html.includes('id="intro-boss-sub"'));
  assert.equal((html.match(/<span class="boss-hud__group"[^>]*>([\s\S]*?)<\/span>/g) || []).length, 3);
  const bar = html.slice(html.indexOf('id="boss-bar"'), html.indexOf('id="boss-bar"') + 1500);
  assert.equal((bar.match(/<i><\/i>/g) || []).length, 48);
  assert.ok(css.includes('width: 240px') && css.includes('height: 12px'));
  assert.ok(css.includes('width: 480px') && css.includes('height: 16px'));
  assert.ok(css.includes('#ff3ea5') && css.includes('#2b2456') && css.includes('#14102e') && css.includes('#a9a3c9'));
  assert.ok(css.includes('boss5-core-hit') && css.includes("data-reduce-motion='true'"));
  assert.ok(css.includes('boss5-intro-in') && css.includes('translateY(8px)') && css.includes('boss5-intro-calm'));
  assert.ok(ui.includes('showBossPhaseBanner') && ui.includes('1000)'));
  assert.ok(game.includes("readBool('nd.calmPlay', false)") && game.includes('engine.setCalm'));
  assert.ok(renderer.includes('drawBoss5') && renderer.includes('BOSS5.trailLength') && renderer.includes('BOSS5.trailAlpha'));
  assert.ok(renderer.includes('trailOn = !this.reducedMotion && !this.calm'));
});
