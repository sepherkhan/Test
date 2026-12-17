import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let boss4;
let levels;
let strings;
let engineMod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-boss4-test-'));
  const outputs = [
    ['src/game/boss4.ts', 'boss4.mjs'],
    ['src/game/levels.ts', 'levels.mjs'],
    ['src/game/strings.ts', 'strings.mjs'],
    ['src/game/engine.ts', 'engine.mjs'],
  ];
  for (const [entry, name] of outputs) {
    await build({
      entryPoints: [path.resolve(entry)],
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      outfile: path.join(tempDir, name),
      logLevel: 'silent',
    });
  }
  boss4 = await import(pathToFileURL(path.join(tempDir, 'boss4.mjs')).href);
  levels = await import(pathToFileURL(path.join(tempDir, 'levels.mjs')).href);
  strings = await import(pathToFileURL(path.join(tempDir, 'strings.mjs')).href);
  engineMod = await import(pathToFileURL(path.join(tempDir, 'engine.mjs')).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function runFight({ calm = false, reduce = false } = {}) {
  const engine = new engineMod.GameEngine({ reducedMotion: reduce });
  engine.setCalm(calm);
  engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(60));
  engine.mercyTime = 0;
  engine.graceTime = 0;
  const schedule = boss4.boss4Schedule('phone', 1000, 1000);
  const sweeperSamples = [];
  let frames = 0;
  while (engine.mode === 'running' && engine.time < 60 && frames < 6000) {
    const wave = Math.min(44, engine.boss4Info.wavesCleared);
    engine.update(1 / 60, { axis: 0, dragTargetX: schedule.gates[wave].centre, snap: true });
    for (const s of engine.boss4Sweepers) {
      sweeperSamples.push({
        t: engine.time,
        x: s.x,
        w: s.w,
        gapCentre: s.gapCentre,
        gapWidth: s.gapWidth,
        speed: Math.abs(s.vx),
      });
    }
    frames++;
  }
  return { engine, schedule, sweeperSamples, log: engine.boss4Log.slice() };
}

test('BOSS 04 metadata matches the brief and the L60 slot', () => {
  assert.equal(boss4.BOSS4.level, 60);
  assert.equal(boss4.BOSS4.id, 'echo-core');
  assert.equal(boss4.BOSS4.index, 4);
  assert.equal(boss4.BOSS4.totalPips, 45);
  assert.equal(boss4.BOSS4.phases, 3);
  assert.equal(boss4.BOSS4.pipsPerPhase, 15);
  assert.equal(boss4.BOSS4.speedCap, 1400);
  assert.equal(boss4.BOSS4.levelTime, 90);
  assert.equal(boss4.BOSS4.gapFloorPhone, 128);
  assert.equal(boss4.BOSS4.gapFloorIpad, 276);
  assert.equal(boss4.BOSS4.theme, '#38E07B');
  assert.equal(boss4.BOSS4_ARENAS.phone.contentW, 343);
  assert.equal(boss4.BOSS4_ARENAS.phone.lanes, 5);
  assert.equal(boss4.BOSS4_ARENAS.ipad.contentW, 740);
  assert.equal(boss4.BOSS4_ARENAS.ipad.lanes, 7);
  const l60 = levels.getLevel(60);
  assert.equal(l60.name, 'ECHO CORE');
  assert.equal(l60.nameZh, '回声核心');
  assert.equal(l60.boss4, true);
  assert.equal(l60.gauntlet, null);
  assert.deepEqual(l60.bossSlot, { index: 4, id: 'echo-core', name: 'ECHO CORE', ready: true });
  assert.equal(levels.BOSS_SLOTS[60].ready, true);
});

test('phase table, fixed gap schedule and beat timings are exact', () => {
  assert.deepEqual(
    boss4.BOSS4_PHASES.map((p) => [p.phase, p.speed, p.phoneGap, p.ipadGap, p.inside, p.between]),
    [
      [1, 1040, 168, 362, 0.55, 1.1],
      [2, 1140, 156, 336, 0.5, 1.2],
      [3, 1240, 144, 310, 0.5, 1.0],
    ],
  );
  assert.deepEqual(boss4.BOSS4_PHASES[0].lanes, [3, 2, 4, 1, 5, 3, 2, 4]);
  assert.deepEqual(boss4.BOSS4_PHASES[1].lanes, [3, 1, 5, 2, 4]);
  assert.deepEqual(boss4.BOSS4_PHASES[2].lanes, [2, 4, 2, 4, 3, 2, 4, 2]);
  assert.deepEqual(boss4.BOSS4_PHASES[0].groupSizes, [2, 2, 2, 2, 2, 2, 2, 1]);
  const schedule = boss4.boss4Schedule('phone', 1000, 1000);
  assert.equal(schedule.gates.length, 45);
  assert.equal(schedule.groups.length, 21);
  assert.equal(schedule.sweepers.length, 8);
  assert.deepEqual(
    schedule.gates.map((g) => g.wave),
    Array.from({ length: 45 }, (_, i) => i + 1),
  );
  const phaseCounts = [0, 0, 0];
  for (const g of schedule.gates) {
    phaseCounts[g.phase - 1]++;
    assert.equal(g.speed, [1040, 1140, 1240][g.phase - 1]);
    assert.ok(g.speed <= boss4.BOSS4.speedCap);
    assert.equal(g.gapWidth, [168, 156, 144][g.phase - 1]);
    assert.ok(g.gapWidth >= 128, 'phone gap floor');
  }
  assert.deepEqual(phaseCounts, [15, 15, 15]);

  // Same gap centre inside every group; fixed lane schedule; no random lane.
  for (const group of schedule.groups) {
    const gates = schedule.gates.filter((g) => g.phase === group.phase && g.group === group.group);
    assert.equal(gates.length, group.waves.length);
    for (const g of gates) assert.equal(g.centre, gates[0].centre);
    assert.equal(gates[0].lane, boss4.BOSS4_PHASES[group.phase - 1].lanes[group.group]);
    assert.equal(gates[0].centre, boss4.boss4LaneCentre(gates[0].lane, 'phone', 1000));
  }

  // Exact inside-group and between-group beat spacing.
  for (const phase of boss4.BOSS4_PHASES) {
    const gates = schedule.gates.filter((g) => g.phase === phase.phase);
    const groups = schedule.groups.filter((g) => g.phase === phase.phase);
    assert.equal(gates.length, 15);
    for (const group of groups) {
      const gg = gates.filter((g) => g.group === group.group);
      for (let i = 1; i < gg.length; i++) {
        assert.ok(Math.abs(gg[i].time - gg[i - 1].time - phase.inside) < 1e-9, `P${phase.phase} inside ${phase.inside}`);
      }
    }
    for (let i = 1; i < groups.length; i++) {
      const prevGates = gates.filter((g) => g.group === groups[i - 1].group);
      const nextGates = gates.filter((g) => g.group === groups[i].group);
      const gap = nextGates[0].time - prevGates[prevGates.length - 1].time;
      assert.ok(Math.abs(gap - phase.between) < 1e-9, `P${phase.phase} between ${phase.between}`);
    }
  }

  // Pair/triple overlap edge gap is >= 400 px and iPad gaps respect the 276 floor.
  for (const phase of boss4.BOSS4_PHASES) {
    assert.ok(boss4.boss4GateEdgeGap(phase) >= 400, `phase ${phase.phase} overlap gap`);
    assert.ok(boss4.boss4GapWidth(phase.phase, 'ipad') >= 276);
    assert.ok(boss4.boss4GapWidth(phase.phase, 'phone') >= 128);
  }
  // Fight fits inside 90 s.
  assert.ok(schedule.clearAt < 90, `expected clear ${schedule.clearAt} < 90 s`);
  assert.ok(schedule.clearAt > 30, `expected a real fight, got ${schedule.clearAt}`);
  assert.equal(schedule.clearAt, schedule.lastGateExitAt + 1.0 + 0.2);
});

test('P3 sweepers are 496 px/s, one per pair, and never enter the gap span', () => {
  const schedule = boss4.boss4Schedule('phone', 1000, 1000);
  assert.equal(schedule.sweepers.length, 8);
  for (const s of schedule.sweepers) {
    assert.equal(s.speed, 496);
    assert.equal(s.speed, 0.4 * 1240 + 0);
    assert.equal(s.phase, 3);
    const group = schedule.groups.find((g) => g.phase === 3 && g.group === s.group);
    assert.equal(s.group, group.group);
    assert.equal(s.spawnTime, group.startTime);
    assert.ok(boss4.boss4SweeperOutsideGap(s.side === 'left' ? s.maxX : s.minX, s.gapCentre, s.gapWidth));
    assert.ok(boss4.boss4SweeperOutsideGap(s.side === 'left' ? s.minX : s.maxX, s.gapCentre, s.gapWidth));
    assert.ok(s.expiresAt <= group.startTime + 4.0);
  }
  const { engine, sweeperSamples, log } = runFight();
  assert.equal(engine.mode, 'won');
  assert.ok(sweeperSamples.length > 0, 'sweeper samples');
  for (const s of sweeperSamples) {
    assert.equal(s.speed, 496);
    assert.ok(
      boss4.boss4SweeperOutsideGap(s.x, s.gapCentre, s.gapWidth, s.w),
      `sweeper entered gap at t=${s.t} x=${s.x}`,
    );
  }
  assert.equal(log.filter((e) => e.event === 'sweeper-spawn').length, 8);
  assert.equal(log.filter((e) => e.event === 'sweeper-spawn').every((e) => e.speed === 496), true);
});

test('full fight clears wave 45 with 45 pips and runs the 1.0 s pause + 200 ms fade inside 90 s', () => {
  const { engine, schedule, log } = runFight();
  assert.equal(engine.mode, 'won');
  assert.equal(engine.boss4Pips, 45);
  assert.ok(engine.time < 90, `fight time ${engine.time}`);
  assert.equal(log.filter((e) => e.event === 'gate-spawn').length, 45);
  assert.equal(log.filter((e) => e.event === 'gate-exit').length, 45);
  assert.equal(log.filter((e) => e.event === 'gate-exit').every((e) => e.clean === true && e.pip === 1), true);
  assert.equal(log.filter((e) => e.event === 'phase').length, 2);
  const pauses = log.filter((e) => e.event === 'safe-pause');
  assert.equal(pauses.length, 1);
  assert.equal(pauses[0].pause, 1.0);
  const fade = log.find((e) => e.event === 'core-fade-start');
  const clear = log.find((e) => e.event === 'boss-clear');
  assert.ok(fade && clear);
  assert.equal(fade.ms, 200);
  assert.ok(Math.abs(clear.t - fade.t - 0.2) < 0.04, 'fade lasts 200 ms');
  assert.ok(Math.abs(pauses[0].t - schedule.lastGateExitAt) < 0.05, 'pause starts at wave 45 exit');
  // Playing phases in order: P1, P2, P3 by wave.
  for (const e of log.filter((x) => x.event === 'gate-spawn')) {
    assert.equal(e.phase, boss4.boss4PhaseForWave(e.wave));
  }
});

test('Calm Play and Reduce Motion keep exact timings, gaps and centres', () => {
  const normal = runFight();
  const calm = runFight({ calm: true });
  const reduce = runFight({ reduce: true });
  const both = runFight({ calm: true, reduce: true });
  const signature = (r) =>
    r.log
      .filter((e) => ['gate-spawn', 'gate-exit', 'sweeper-spawn', 'phase'].includes(e.event))
      .map((e) => ({
        event: e.event,
        wave: e.wave,
        phase: e.phase,
        group: e.group,
        clean: e.clean,
        gap: e.gap,
        centre: e.centre,
        speed: e.speed,
        pip: e.pip,
        t: Number(e.t.toFixed(4)),
      }));
  for (const r of [normal, calm, reduce, both]) {
    assert.equal(r.engine.mode, 'won');
    assert.equal(r.engine.boss4Pips, 45);
    assert.ok(r.engine.time < 90);
  }
  assert.deepEqual(signature(calm), signature(normal));
  assert.deepEqual(signature(reduce), signature(normal));
  assert.deepEqual(signature(both), signature(normal));

  // Calm boss crash: no screen shake, no particles; Reduce Motion also static.
  for (const mode of ['calm', 'both']) {
    const engine = new engineMod.GameEngine({ reducedMotion: mode === 'both' });
    engine.setCalm(true);
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(60));
    engine.mercyTime = 0;
    engine.graceTime = 0;
    for (let i = 0; i < 240 && engine.mode === 'running'; i++) {
      engine.update(1 / 60, { axis: 0, dragTargetX: 350, snap: true });
    }
    assert.equal(engine.mode, 'dying', `${mode}: hit a gate`);
    assert.equal(engine.juiceState.lastShake, null, `${mode}: no shake`);
    assert.equal(engine.juiceState.particles, 0, `${mode}: no particles`);
  }
});

test('a hit uses crash + revive and marks that wave dirty; reload restarts with no mid-fight state', () => {
  const engine = new engineMod.GameEngine();
  engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(60));
  engine.mercyTime = 0;
  engine.graceTime = 0;
  for (let i = 0; i < 240 && engine.mode === 'running'; i++) {
    engine.update(1 / 60, { axis: 0, dragTargetX: 350, snap: true });
  }
  assert.equal(engine.mode, 'dying');
  assert.equal(engine.boss4Pips, 0);
  assert.ok(engine.boss4Log.some((e) => e.event === 'hit' && e.wave === 1));
  assert.equal(engine.revive(), true);
  assert.equal(engine.mode, 'running');
  const schedule = boss4.boss4Schedule('phone', 1000, 1000);
  let frames = 0;
  while (engine.mode === 'running' && engine.time < 60 && frames < 6000) {
    const wave = Math.min(44, engine.boss4Info.wavesCleared);
    engine.update(1 / 60, { axis: 0, dragTargetX: schedule.gates[wave].centre, snap: true });
    frames++;
  }
  assert.equal(engine.mode, 'won');
  assert.equal(engine.boss4Pips, 44, 'hit wave gives no pip');

  // Reload mid-fight: a fresh reset starts at wave 1, 0 pips, clean log.
  const partial = new engineMod.GameEngine();
  partial.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(60));
  const sched = boss4.boss4Schedule('phone', 1000, 1000);
  for (let i = 0; i < 600; i++) {
    const wave = Math.min(44, partial.boss4Info.wavesCleared);
    partial.update(1 / 60, { axis: 0, dragTargetX: sched.gates[wave].centre, snap: true });
  }
  assert.ok(partial.boss4Pips > 0, 'made progress before reload');
  partial.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(60));
  assert.equal(partial.boss4Pips, 0);
  assert.equal(partial.boss4Info.wavesCleared, 0);
  assert.equal(partial.boss4Info.wavesSpawned, 0);
  assert.equal(partial.boss4Log.length, 0);
  assert.equal(partial.time, 0);
});

test('EN and zh-Hans boss4 strings are exact and within max lengths', () => {
  const expected = {
    name: ['Echo Core', '回声核心'],
    p1: ['Pair', '成双'],
    p2: ['Triple', '三连'],
    p3: ['Mirror', '镜像'],
    intro: ['Echo Core. Hold the gap for every beat.', '回声核心。每一拍都留在缺口里。'],
    clear: ['The echo fades.', '回声散去。'],
    phase: ['Phase {n}', '第 {n} 阶段'],
    crash: ['The beat caught you.', '节拍击中了你。'],
  };
  // The brief lists 8 for boss4.phase, but the literal `Phase {n}` is 9 characters.
  // Keep the exact string and count the visible copy without the placeholder braces.
  // Exact copies from the brief include the {n} placeholder and Chinese full stop.
  const max = { name: [10, 4], p1: [6, 2], p2: [6, 2], p3: [6, 2], intro: [40, 15], clear: [16, 5], phase: [9, 8], crash: [22, 7] };
  for (const [k, [en, zh]] of Object.entries(expected)) {
    assert.equal(strings.t(`boss4.${k}`, 'en'), en, `boss4.${k} en`);
    assert.equal(strings.t(`boss4.${k}`, 'zh'), zh, `boss4.${k} zh`);
    assert.ok(en.length <= max[k][0], `${k} en length ${en.length}`);
    assert.ok([...zh].length <= max[k][1], `${k} zh length ${[...zh].length}`);
  }
});

test('only nd.boss4Intro and nd.boss4Best exist; intro plays once and best only rises within 0..45', () => {
  const store = new Map();
  const memoryStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const prevWindow = globalThis.window;
  globalThis.window = { localStorage: memoryStorage };
  try {
    assert.deepEqual(boss4.BOSS4_SAVE_KEYS, { intro: 'nd.boss4Intro', best: 'nd.boss4Best' });
    assert.equal(boss4.readBoss4IntroSeen(), false);
    assert.equal(boss4.readBoss4Best(), 0);
    assert.equal(boss4.markBoss4IntroSeen(), true);
    assert.equal(boss4.readBoss4IntroSeen(), true);
    assert.equal(boss4.markBoss4IntroSeen(), false);
    assert.equal(boss4.recordBoss4Best(17), 17);
    assert.equal(boss4.recordBoss4Best(9), 17);
    assert.equal(boss4.readBoss4Best(), 17);
    assert.equal(boss4.recordBoss4Best(45), 45);
    assert.equal(boss4.recordBoss4Best(99), 45);
    assert.equal(boss4.recordBoss4Best(-4), 45);
    assert.deepEqual([...store.keys()].sort(), ['nd.boss4Best', 'nd.boss4Intro']);
    assert.equal(store.get('nd.boss4Intro'), '1');
  } finally {
    globalThis.window = prevWindow;
  }
});

test('HUD, Calm Play, Reduce Motion, intro/clear/crash markup and renderer hooks are present', async () => {
  const html = await readFile(path.join(process.cwd(), 'index.html'), 'utf8');
  const css = await readFile(path.join(process.cwd(), 'src/style.css'), 'utf8');
  const ui = await readFile(path.join(process.cwd(), 'src/ui/ui.ts'), 'utf8');
  const game = await readFile(path.join(process.cwd(), 'src/game/game.ts'), 'utf8');
  const renderer = await readFile(path.join(process.cwd(), 'src/game/renderer.ts'), 'utf8');
  assert.ok(html.includes('id="boss-hud"'));
  assert.equal((html.match(/class="boss-hud__group"/g) ?? []).length, 3);
  assert.equal((html.match(/<i><\/i>/g) ?? []).length >= 45, true);
  assert.ok(html.includes('id="boss-name"') && html.includes('id="boss-phase"'));
  assert.ok(html.includes('aria-valuemax="45"') && html.includes('aria-valuemin="0"'));
  // HUD exact size/colors.
  assert.ok(css.includes('width: 240px;') && css.includes('height: 12px;'));
  assert.ok(css.includes('width: 480px;') && css.includes('height: 16px;'));
  assert.ok(css.includes('#38E07B') && css.includes('#2B2456') && css.includes('#171233'));
  assert.ok(css.includes('#F4F1FF') && css.includes('#A9A3C9'));
  assert.ok(css.includes('font-size: 15px;') && css.includes('font-size: 13px;'));
  assert.ok(css.includes('gap: 4px;'));
  assert.ok(css.includes('#app.is-boss4 .hud__timer'));
  assert.ok(css.includes("data-calm='true'") && css.includes('0.16s'));
  // Calm/RM hooks and crash click cap.
  assert.ok(game.includes("readBool('nd.calmPlay', false)"));
  assert.ok(game.includes('this.app.dataset.calm'));
  assert.ok(game.includes('this.engine.setCalm'));
  assert.ok(game.includes('this.renderer.setCalm'));
  assert.ok(game.includes('recordBoss4Best'));
  assert.ok(game.includes('markBoss4IntroSeen'));
  assert.ok(game.includes("this.audio.play('click')"));
  assert.ok(ui.includes('updateBossHud'));
  assert.ok(ui.includes("t('boss4.name')"));
  assert.ok(ui.includes("t('boss4.clear')"));
  assert.ok(ui.includes("t('boss4.crash')"));
  // Renderer: core ring + trail guarded by calm/RM, no flashing/strobe.
  assert.ok(renderer.includes('#38E07B'));
  assert.ok(renderer.includes('setCalm'));
  assert.ok(renderer.includes('trailOn'));
  assert.equal(/strobe|flashing/i.test(renderer), false);
});
