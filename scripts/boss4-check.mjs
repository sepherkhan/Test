import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const tempDir = await mkdtemp(path.join(tmpdir(), 'neon-boss4-check-'));
const outputs = [
  ['src/game/boss4.ts', 'boss4.mjs'],
  ['src/game/levels.ts', 'levels.mjs'],
  ['src/game/strings.ts', 'strings.mjs'],
  ['src/game/engine.ts', 'engine.mjs'],
];
try {
  for (const [entry, name] of outputs) {
    await build({
      entryPoints: [path.resolve(root, entry)],
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      outfile: path.join(tempDir, name),
      logLevel: 'silent',
    });
  }
  const boss4 = await import(pathToFileURL(path.join(tempDir, 'boss4.mjs')).href);
  const levels = await import(pathToFileURL(path.join(tempDir, 'levels.mjs')).href);
  const strings = await import(pathToFileURL(path.join(tempDir, 'strings.mjs')).href);
  const { GameEngine } = await import(pathToFileURL(path.join(tempDir, 'engine.mjs')).href);

  let failed = 0;
  const check = (ok, label, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
    if (!ok) failed++;
  };

  // 1. Speed and gap.
  const sched = boss4.boss4Schedule('phone', 1000, 1000);
  const phases = boss4.BOSS4_PHASES;
  check(
    phases.every((p) => p.speed === [1040, 1140, 1240][p.phase - 1] && p.speed <= 1400),
    'speed 1040/1140/1240 <= 1400',
  );
  check(
    phases.every((p) => boss4.boss4GapWidth(p.phase, 'phone') === [168, 156, 144][p.phase - 1]),
    'gap widths 168/156/144 phone',
  );
  check(boss4.BOSS4.gapFloorPhone === 128 && boss4.BOSS4.gapFloorIpad === 276, 'gap floor 128 phone / 276 iPad');
  check(
    phases.every((p) => boss4.boss4GapWidth(p.phase, 'ipad') >= 276 && boss4.boss4GateEdgeGap(p) >= 400),
    'iPad gaps >= 276 and pair overlap >= 400 px',
  );

  // 2. Beat timings exact, fixed gap centre inside each group.
  let timingOk = true;
  let centerOk = true;
  for (const phase of phases) {
    const groups = sched.groups.filter((g) => g.phase === phase.phase);
    const gates = sched.gates.filter((g) => g.phase === phase.phase);
    for (const group of groups) {
      const gg = gates.filter((g) => g.group === group.group);
      for (let i = 1; i < gg.length; i++) {
        if (Math.abs(gg[i].time - gg[i - 1].time - phase.inside) > 1e-9) timingOk = false;
        if (gg[i].centre !== gg[i - 1].centre) centerOk = false;
      }
    }
    for (let i = 1; i < groups.length; i++) {
      const prev = gates.filter((g) => g.group === groups[i - 1].group);
      const next = gates.filter((g) => g.group === groups[i].group);
      if (Math.abs(next[0].time - prev[prev.length - 1].time - phase.between) > 1e-9) timingOk = false;
    }
  }
  check(timingOk, 'inside 0.55/0.5/0.5, between 1.1/1.2/1.0');
  check(centerOk && sched.gates.length === 45, 'same gap centre in each group, 45 waves');
  check(
    JSON.stringify(phases[0].lanes) === JSON.stringify([3, 2, 4, 1, 5, 3, 2, 4]) &&
      JSON.stringify(phases[1].lanes) === JSON.stringify([3, 1, 5, 2, 4]) &&
      JSON.stringify(phases[2].lanes) === JSON.stringify([2, 4, 2, 4, 3, 2, 4, 2]),
    'fixed lane schedules P1/P2/P3',
  );

  // 3. Sweeper + clear inside 90 s.
  const run = (calm = false, reduce = false) => {
    const engine = new GameEngine({ reducedMotion: reduce });
    engine.setCalm(calm);
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(60));
    engine.mercyTime = 0;
    engine.graceTime = 0;
    let sweeperOk = true;
    let sweeperCount = 0;
    let frames = 0;
    while (engine.mode === 'running' && engine.time < 60 && frames < 6000) {
      const wave = Math.min(44, engine.boss4Info.wavesCleared);
      engine.update(1 / 60, { axis: 0, dragTargetX: sched.gates[wave].centre, snap: true });
      for (const s of engine.boss4Sweepers) {
        sweeperCount++;
        if (Math.abs(s.vx) !== 496) sweeperOk = false;
        if (!boss4.boss4SweeperOutsideGap(s.x, s.gapCentre, s.gapWidth, s.w)) sweeperOk = false;
      }
      frames++;
    }
    return { engine, sweeperOk, sweeperCount, log: engine.boss4Log.slice() };
  };
  const normal = run();
  check(
    sched.sweepers.length === 8 && normal.sweeperOk && normal.sweeperCount > 0,
    'P3 sweeper 496 px/s, one per pair, never in gap span',
    `${normal.sweeperCount} samples`,
  );
  check(
    normal.engine.mode === 'won' && normal.engine.boss4Pips === 45 && normal.engine.time < 90,
    'level clear after wave 45 fits inside 90 s',
    `t=${normal.engine.time.toFixed(2)} s, pips=${normal.engine.boss4Pips}`,
  );
  const pauses = normal.log.filter((e) => e.event === 'safe-pause');
  const fade = normal.log.find((e) => e.event === 'core-fade-start');
  const clear = normal.log.find((e) => e.event === 'boss-clear');
  check(
    pauses.length === 1 && pauses[0].pause === 1.0 && fade?.ms === 200 && clear && Math.abs(clear.t - fade.t - 0.2) < 0.04,
    '1.0 s safe pause + 200 ms core fade before clear',
  );

  // 4. Calm Play and Reduce Motion equivalence.
  const calm = run(true, false);
  const reduce = run(false, true);
  const both = run(true, true);
  const signature = (r) =>
    r.log
      .filter((e) => ['gate-spawn', 'gate-exit', 'sweeper-spawn', 'phase'].includes(e.event))
      .map((e) => [e.event, e.wave, e.phase, e.group, e.clean, e.gap, e.centre, e.speed, e.pip, Number(e.t.toFixed(4))]);
  const baseSig = JSON.stringify(signature(normal));
  check(
    [calm, reduce, both].every((r) => r.engine.mode === 'won' && r.engine.boss4Pips === 45 && JSON.stringify(signature(r)) === baseSig),
    'Calm Play / Reduce Motion keep exact timings, gaps and centres',
  );
  const crash = (c, rm) => {
    const engine = new GameEngine({ reducedMotion: rm });
    engine.setCalm(c);
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(60));
    engine.mercyTime = 0;
    engine.graceTime = 0;
    for (let i = 0; i < 240 && engine.mode === 'running'; i++) {
      engine.update(1 / 60, { axis: 0, dragTargetX: 350, snap: true });
    }
    return engine;
  };
  const calmCrash = crash(true, false);
  const bothCrash = crash(true, true);
  check(
    calmCrash.mode === 'dying' && calmCrash.juiceState.lastShake === null && calmCrash.juiceState.particles === 0 &&
      bothCrash.mode === 'dying' && bothCrash.juiceState.lastShake === null && bothCrash.juiceState.particles === 0,
    'Calm / both: static core, no trail, no shake, no particles',
  );
  const srcGame = await readFile(path.join(root, 'src/game/game.ts'), 'utf8');
  const srcRenderer = await readFile(path.join(root, 'src/game/renderer.ts'), 'utf8');
  const srcCss = await readFile(path.join(root, 'src/style.css'), 'utf8');
  check(
    srcGame.includes("readBool('nd.calmPlay', false)") && srcGame.includes("this.audio.play('click')") &&
      srcRenderer.includes('setCalm') && srcRenderer.includes('#38E07B') && srcCss.includes('0.16s'),
    'Calm Play wiring: static core, trail off, crash click cap, menu fade 160 ms',
  );

  // 5. Save and strings.
  const store = new Map();
  const prev = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  let saveOk;
  try {
    saveOk =
      boss4.readBoss4IntroSeen() === false &&
      boss4.markBoss4IntroSeen() === true &&
      boss4.readBoss4IntroSeen() === true &&
      boss4.markBoss4IntroSeen() === false &&
      boss4.recordBoss4Best(12) === 12 &&
      boss4.recordBoss4Best(5) === 12 &&
      boss4.recordBoss4Best(99) === 45 &&
      boss4.readBoss4Best() === 45 &&
      JSON.stringify([...store.keys()].sort()) === JSON.stringify(['nd.boss4Best', 'nd.boss4Intro']);
  } finally {
    globalThis.window = prev;
  }
  check(saveOk, 'nd.boss4Intro plays once; nd.boss4Best 0..45 only rises; only two keys');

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
  check(
    Object.entries(expected).every(([k, [en, zh]]) => strings.t(`boss4.${k}`, 'en') === en && strings.t(`boss4.${k}`, 'zh') === zh),
    'EN + zh boss4 strings exact',
  );

  if (failed > 0) {
    console.error(`\nBOSS 04 check failed: ${failed} check(s) failed.`);
    process.exitCode = 1;
  } else {
    console.log('\nBOSS 04 ECHO CORE check passed.');
  }
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
