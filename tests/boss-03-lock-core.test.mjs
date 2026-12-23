import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let boss3;
let levels;
let strings;
let GameEngine;
let tempDir;

function installWindow(innerWidth = 390) {
  const map = new Map();
  globalThis.window = {
    innerWidth,
    localStorage: {
      getItem: (key) => (map.has(key) ? map.get(key) : null),
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
      clear: () => map.clear(),
    },
  };
  return map;
}

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-boss3-'));
  const out = path.join(tempDir, 'boss3.mjs');
  await build({
    stdin: {
      contents: `
        export * as boss3 from './src/game/boss3.ts';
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
  boss3 = mod.boss3;
  levels = mod.levels;
  strings = mod.strings;
  GameEngine = mod.GameEngine;
});

after(async () => {
  delete globalThis.window;
  await rm(tempDir, { recursive: true, force: true });
});

const ctl = (x) => ({ axis: 0, dragTargetX: x, snap: true });

function resetBoss(innerWidth = 390, opts = {}) {
  globalThis.window.innerWidth = innerWidth;
  const events = [];
  const engine = new GameEngine({
    reducedMotion: opts.reducedMotion ?? false,
    onEvent: (event) => events.push(event),
  });
  engine.setReducedMotion(opts.reducedMotion ?? false);
  engine.setCalm(opts.calm ?? false);
  engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(45));
  return { engine, events };
}

function step(engine, dt, x) {
  engine.update(dt, ctl(x));
}

/** Run a full clean fight by stepping to a safe x for each live wave. */
function runClean(innerWidth = 390, opts = {}) {
  const { engine, events } = resetBoss(innerWidth, opts);
  const dt = 1 / 60;
  let target = 500;
  const seen = new Set();
  let guard = 0;
  while (guard++ < 6000) {
    const info = engine.boss3Info;
    const live = engine.boss3Hazards.find((h) => !h.resolved);
    if (live && !seen.has(live.id)) {
      seen.add(live.id);
      if (live.kind === 'lock') {
        const safeLane = live.lanes.includes(5) ? 1 : 5;
        target = boss3.boss3LaneBounds(safeLane, info.arena, 1000).centre;
      } else {
        target = live.gapX + live.gapWidth / 2;
      }
    }
    step(engine, dt, target);
    if (events.some((e) => e.type === 'win')) break;
    assert.equal(events.some((e) => e.type === 'death'), false, 'clean bot must not die');
  }
  return { engine, events, time: engine.time };
}

test('BOSS 03 data, level 45 row, speeds, pips and strings match the brief', () => {
  assert.equal(boss3.BOSS3.level, 45);
  assert.equal(boss3.BOSS3.totalPips, 36);
  assert.equal(boss3.BOSS3.pipsPerPhase, 12);
  assert.equal(boss3.BOSS3.phases, 3);
  assert.equal(boss3.BOSS3.waves, 36);
  assert.equal(boss3.BOSS3.speedCap, 1216);
  assert.equal(boss3.BOSS3.levelTime, 75);
  assert.equal(boss3.BOSS3_SAVE_KEYS.intro, 'nd.boss3Intro');
  assert.equal(boss3.BOSS3_SAVE_KEYS.best, 'nd.boss3Best');

  const l45 = levels.getLevel(45);
  assert.equal(l45.boss3, true);
  assert.equal(l45.name, 'LOCK CORE');
  assert.equal(l45.nameZh, '锁定核心');
  assert.equal(l45.target, 75);
  assert.equal(l45.gauntlet, null);
  assert.equal(l45.solo, null);
  assert.deepEqual(l45.bossSlot, { index: 3, id: 'lock-core', name: 'LOCK CORE', ready: true });
  assert.deepEqual(levels.BOSS_SLOTS[45], { index: 3, id: 'lock-core', name: 'LOCK CORE', ready: true });
  assert.equal(levels.BOSS_SLOTS[75].index, 5);

  for (const p of boss3.BOSS3_PHASES) {
    assert.ok(p.speed <= 1216, `phase ${p.phase} speed ${p.speed} <= 1216`);
    assert.equal(p.pips, 12);
    assert.equal(p.waves, 12);
  }
  assert.deepEqual(
    boss3.BOSS3_PHASES.map((p) => [p.phase, p.speed, p.warning, p.gap, p.width, p.lanesCovered]),
    [
      [1, 880, 0.8, 1.1, 68, 1],
      [2, 940, 0.9, 1.2, 136, 2],
      [3, 1000, 0.85, 1.0, 136, 2],
    ],
  );

  const exact = {
    'boss3.name': ['Lock Core', '锁定核心'],
    'boss3.p1': ['Mark', '标记'],
    'boss3.p2': ['Wide', '宽锁'],
    'boss3.p3': ['Mix', '混合'],
    'boss3.intro': ['Lock Core. Leave the marked lane.', '锁定核心。离开被标记的轨道。'],
    'boss3.clear': ['The core is still.', '核心已静止。'],
    'boss3.phase': ['Phase {n}', '第 {n} 阶段'],
    'boss3.crash': ['The lock caught you.', '锁定击中了。'],
  };
  for (const [key, [en, zh]] of Object.entries(exact)) {
    assert.equal(strings.t(key, 'en'), en, `${key} EN`);
    assert.equal(strings.t(key, 'zh'), zh, `${key} zh`);
  }
});

test('BOSS 03 geometry keeps free spans at or above the floor on phone and iPad', () => {
  assert.deepEqual(boss3.BOSS3_ARENAS.phone, {
    id: 'phone',
    contentW: 343,
    contentH: 720,
    lanes: 5,
    laneWidth: 68,
    gapFloor: 172,
    gateGap: 172,
    hazardHeight: 120,
  });
  assert.deepEqual(boss3.BOSS3_ARENAS.ipad, {
    id: 'ipad',
    contentW: 740,
    contentH: 1024,
    lanes: 7,
    laneWidth: 98,
    gapFloor: 372,
    gateGap: 372,
    hazardHeight: 180,
  });
  for (const arena of ['phone', 'ipad']) {
    const floor = boss3.BOSS3_ARENAS[arena].gapFloor;
    for (const phase of [1, 2, 3]) {
      assert.ok(boss3.boss3FreeSpan(phase, arena, 'lock') >= floor, `${arena} P${phase} lock free span`);
      assert.ok(boss3.boss3FreeSpan(phase, arena, 'lock') >= (arena === 'phone' ? 172 : 372));
    }
    assert.ok(boss3.boss3FreeSpan(1, arena, 'lock') >= (arena === 'phone' ? 275 : 0));
    assert.ok(boss3.boss3FreeSpan(2, arena, 'lock') >= (arena === 'phone' ? 207 : 0));
    assert.equal(boss3.boss3FreeSpan(3, arena, 'gate'), floor);
    for (const side of ['left', 'right']) {
      const geo = boss3.boss3GateGeometry(side, arena, 1000);
      assert.ok(geo.gapWidth >= floor, `${arena} gate ${side} gap`);
      assert.ok(geo.blockWidth > 0);
      const offset = boss3.boss3ContentOffset(arena, 1000);
      assert.ok(geo.blockX >= offset - 1e-9);
      assert.ok(geo.gapX + geo.gapWidth <= offset + boss3.BOSS3_ARENAS[arena].contentW + 1e-9);
    }
  }

  // Lock lanes: player's lane plus the neighbour toward centre.
  assert.deepEqual(boss3.boss3LockLanes(1, 'phone'), [1, 2]);
  assert.deepEqual(boss3.boss3LockLanes(2, 'phone'), [2, 3]);
  assert.deepEqual(boss3.boss3LockLanes(4, 'phone'), [3, 4]);
  assert.deepEqual(boss3.boss3LockLanes(5, 'phone'), [4, 5]);
  assert.deepEqual(boss3.boss3LockLanes(1, 'ipad'), [1, 2]);
  assert.deepEqual(boss3.boss3LockLanes(7, 'ipad'), [6, 7]);
  assert.equal(boss3.boss3LaneForX(500, 'phone', 1000), 3);
  assert.equal(boss3.boss3LaneForX(500, 'ipad', 1000), 4);
  assert.equal(boss3.boss3LaneForX(0, 'phone', 1000), 1);
  assert.equal(boss3.boss3LaneForX(1000, 'phone', 1000), 5);
});

test('BOSS 03 fixed schedule: 3 phases, speeds, warnings, gaps and P3 alternation', () => {
  for (const arena of ['phone', 'ipad']) {
    const s1 = boss3.boss3Schedule(arena);
    const s2 = boss3.boss3Schedule(arena);
    assert.deepEqual(s1, s2, 'deterministic schedule');
    assert.equal(s1.waves.length, 36);
    let prevImpact = -Infinity;
    let prevSpawn = -Infinity;
    for (const w of s1.waves) {
      const p = boss3.boss3Phase(w.phase);
      assert.equal(w.phase, boss3.boss3PhaseForWave(w.wave));
      assert.equal(w.speed, p.speed);
      assert.ok(w.speed <= 1216);
      if (w.kind === 'gate') {
        assert.equal(w.warning, 0.7);
        assert.equal(w.gapWidth, arena === 'phone' ? 172 : 372);
        assert.ok(w.width > 0);
      } else {
        assert.equal(w.warning, p.warning);
        assert.equal(w.width, p.width);
        assert.equal(w.gapWidth, 0);
      }
      // No wave arrives while the last pillar is still above the player plane.
      assert.ok(w.time >= prevImpact - 1e-9, `${arena} wave ${w.wave} waits for previous impact`);
      if (w.wave > 1) assert.ok(Math.abs(w.gap - p.gap) < 1e-9, `${arena} wave ${w.wave} gap`);
      assert.ok(Math.abs(w.impactAt - (w.time + w.warning)) < 1e-9);
      prevImpact = w.impactAt;
      prevSpawn = w.time;
      assert.ok(w.time >= prevSpawn - 1e-9);
    }
    // Phase windows and spawn gaps.
    assert.equal(s1.waves[0].time, 1.0);
    for (const w of s1.waves) {
      if (w.wave >= 2 && w.wave <= 12) assert.ok(Math.abs(w.time - s1.waves[w.wave - 2].time - 1.1) < 1e-9);
      if (w.wave >= 14 && w.wave <= 24) assert.ok(Math.abs(w.time - s1.waves[w.wave - 2].time - 1.2) < 1e-9);
      if (w.wave >= 26) assert.ok(Math.abs(w.time - s1.waves[w.wave - 2].time - 1.0) < 1e-9);
    }
    // P1 all single-lane locks; P2 all double-lane locks (despite brief naming MIX phases).
    assert.equal(s1.waves.slice(0, 12).every((w) => w.phase === 1 && w.kind === 'lock' && w.lanesCovered === 1), true);
    assert.equal(s1.waves.slice(12, 24).every((w) => w.phase === 2 && w.kind === 'lock' && w.lanesCovered === 2), true);
    // P3 alternates lock, gate, and never both in one wave.
    for (let i = 24; i < 36; i++) {
      const w = s1.waves[i];
      assert.equal(w.phase, 3);
      assert.equal(w.kind, i % 2 === 0 ? 'lock' : 'gate', `wave ${w.wave} P3 kind`);
      assert.equal(w.lanesCovered, w.kind === 'lock' ? 2 : 1);
      assert.equal(w.kind === 'lock' ? w.width : w.gapWidth, w.kind === 'lock' ? 136 : arena === 'phone' ? 172 : 372);
    }
    assert.ok(s1.clearAt < 75, `clearAt ${s1.clearAt} fits in 75 s`);
    assert.ok(Math.abs(s1.clearAt - (s1.lastImpactAt + 1.0 + 0.2)) < 1e-9);
    assert.ok(boss3.boss3ExpectedDuration(arena) < 75);
  }
});

test('BOSS 03 save keys: intro plays once, best clamps to 0..36 and only those keys are used', () => {
  const map = installWindow();
  assert.equal(boss3.readBoss3IntroSeen(), false);
  assert.equal(boss3.readBoss3Best(), 0);
  assert.equal(boss3.markBoss3IntroSeen(), true);
  assert.equal(boss3.markBoss3IntroSeen(), false);
  assert.equal(boss3.readBoss3IntroSeen(), true);
  assert.equal(map.get('nd.boss3Intro'), '1');
  assert.equal(boss3.recordBoss3Best(7), 7);
  assert.equal(boss3.recordBoss3Best(3), 7);
  assert.equal(boss3.recordBoss3Best(-4), 7);
  assert.equal(boss3.recordBoss3Best(99), 36);
  assert.equal(boss3.readBoss3Best(), 36);
  assert.deepEqual([...map.keys()].sort(), ['nd.boss3Best', 'nd.boss3Intro']);
});

test('BOSS 03 engine clean phone run: 36 pips, one read per wave, safe pause, fade and win under 75 s', () => {
  installWindow(390);
  const { engine, events, time } = runClean(390);
  const info = engine.boss3Info;
  assert.equal(events.filter((e) => e.type === 'win').length, 1);
  assert.equal(events.filter((e) => e.type === 'death').length, 0);
  assert.equal(info.pips, 36);
  assert.equal(info.wavesCleared, 36);
  assert.equal(info.finished, true);
  assert.equal(info.active, false);
  assert.equal(info.arena, 'phone');
  assert.ok(time < 75, `clean run ${time} < 75`);
  const schedule = boss3.boss3Schedule('phone');
  assert.ok(Math.abs(time - schedule.clearAt) < 0.05, `clear time ${time} vs ${schedule.clearAt}`);
  const spawns = engine.boss3Log.filter((e) => e.event === 'wave-spawn');
  const clears = engine.boss3Log.filter((e) => e.event === 'wave-clear');
  assert.equal(spawns.length, 36);
  assert.equal(clears.length, 36);
  assert.equal(clears.every((e) => e.clean === true && e.pip === 1), true);
  assert.equal(clears.every((e) => e.warning === schedule.waves[e.wave - 1].warning), true);
  assert.equal(spawns.every((e) => e.speed <= 1216), true);
  const safe = engine.boss3Log.find((e) => e.event === 'safe-pause');
  const fade = engine.boss3Log.find((e) => e.event === 'core-fade-start');
  const clear = engine.boss3Log.find((e) => e.event === 'boss-clear');
  assert.ok(safe && fade && clear);
  assert.ok(Math.abs(fade.t - (schedule.lastImpactAt + 1.0)) < 0.05);
  assert.ok(Math.abs(clear.t - (schedule.lastImpactAt + 1.0 + 0.2)) < 0.05);
  assert.equal(clear.pips, 36);
  // Deterministic replay produces the same spawn log.
  const again = runClean(390);
  assert.deepEqual(
    again.engine.boss3Log.filter((e) => e.event === 'wave-spawn').map((e) => [e.wave, e.kind, e.lane, e.x]),
    spawns.map((e) => [e.wave, e.kind, e.lane, e.x]),
  );
});

test('BOSS 03 lock target is read once at mark time and never re-aims or homes', () => {
  installWindow(390);
  const { engine, events } = resetBoss(390);
  const dt = 1 / 60;
  // Stay in lane 3 until wave 1 spawns.
  for (let i = 0; i < 61; i++) step(engine, dt, 500);
  const h1 = engine.boss3Hazards.find((h) => h.wave === 1);
  assert.ok(h1, 'wave 1 spawned');
  assert.equal(h1.lane, 3);
  assert.equal(h1.phase, 1);
  assert.equal(h1.kind, 'lock');
  assert.equal(h1.blockWidth, 68);
  assert.equal(h1.speed, 880);
  assert.deepEqual(h1.lanes, [3]);
  const xBefore = h1.blockX;
  const laneBefore = h1.lane;
  // Move to lane 5 before impact; then return to lane 3 after impact (no second read).
  const lane5 = boss3.boss3LaneBounds(5, 'phone', 1000).centre;
  step(engine, dt, lane5);
  assert.equal(h1.lane, laneBefore);
  assert.equal(h1.blockX, xBefore);
  for (let i = 0; i < 60 && !h1.resolved; i++) step(engine, dt, lane5);
  assert.equal(h1.resolved, true);
  assert.equal(h1.clean, true);
  assert.equal(h1.evaded, true);
  assert.equal(engine.boss3Info.pips, 1);
  assert.equal(events.some((e) => e.type === 'death'), false);
  // Wave 2: spawn while in lane 1, step out, then return to marked lane before impact.
  const lane1 = boss3.boss3LaneBounds(1, 'phone', 1000).centre;
  let h2 = null;
  for (let i = 0; i < 90 && !h2; i++) {
    step(engine, dt, lane1);
    h2 = engine.boss3Hazards.find((h) => h.wave === 2) ?? null;
  }
  assert.ok(h2);
  assert.equal(h2.lane, 1);
  step(engine, dt, boss3.boss3LaneBounds(5, 'phone', 1000).centre);
  for (let i = 0; i < 20; i++) step(engine, dt, lane5);
  // Return to the originally marked lane 1 near impact: still safe (target never changed).
  assert.equal(h2.evaded, true);
  for (let i = 0; i < 60 && !h2.resolved; i++) step(engine, dt, lane1);
  assert.equal(h2.resolved, true);
  assert.equal(h2.lane, 1);
  assert.equal(h2.clean, true);
  assert.equal(engine.boss3Info.pips, 2);
  assert.equal(events.some((e) => e.type === 'death'), false);
  // No homing: live hazard blockX equals its spawn blockX.
  const h3 = engine.boss3Hazards.find((h) => h.wave === 3);
  if (h3) {
    const x = h3.blockX;
    step(engine, dt, lane1);
    assert.equal(h3.blockX, x);
  }
});

test('BOSS 03 pause freezes warning and pillar; resume keeps remaining warning', () => {
  installWindow(390);
  const { engine } = resetBoss(390);
  const dt = 1 / 60;
  for (let i = 0; i < 61; i++) step(engine, dt, 500);
  const h = engine.boss3Hazards.find((x) => x.wave === 1);
  assert.ok(h);
  const spawnAt = h.spawnAt;
  for (let i = 0; i < 15; i++) step(engine, dt, 500);
  const remain1 = engine.boss3Info.remainingWarning;
  const lead1 = h.leadY;
  assert.ok(remain1 !== null && remain1 > 0);
  // Pause: the Game loop stops engine.update, so time, warning and pillar stay put.
  for (let i = 0; i < 120; i++) engine.update(0, { axis: 0, dragTargetX: null, snap: false });
  assert.ok(Math.abs(engine.boss3Info.remainingWarning - remain1) < 1e-6);
  assert.ok(Math.abs(h.leadY - lead1) < 1e-6);
  // Resume: remaining warning continues from the same value.
  step(engine, dt, 500);
  const remain2 = engine.boss3Info.remainingWarning;
  if (remain2 !== null) assert.ok(remain2 < remain1 + 1e-9);
  assert.ok(Math.abs((spawnAt + 0.8) - h.impactAt) < 1e-9);
  // Pillar leading edge reaches the player plane exactly at impactAt.
  while (!h.resolved) step(engine, dt, 500);
  assert.ok(engine.time + 1e-9 >= h.impactAt);
  assert.ok(engine.time - h.impactAt < 0.03);
  assert.ok(Math.abs(h.leadY - 850) < 1e-6);
});

test('BOSS 03 hit uses normal crash and revive, awards no pip and does not double-hit', () => {
  installWindow(390);
  const { engine, events } = resetBoss(390);
  const dt = 1 / 60;
  let guard = 0;
  while (!events.some((e) => e.type === 'death') && guard++ < 400) step(engine, dt, 500);
  assert.equal(events.filter((e) => e.type === 'death').length, 1);
  const info = engine.boss3Info;
  assert.equal(info.pips, 0);
  assert.equal(info.wavesCleared, 1);
  assert.equal(engine.mode, 'dying');
  const hit = engine.boss3Log.find((e) => e.event === 'hit');
  assert.ok(hit);
  assert.equal(hit.wave, 1);
  assert.equal(engine.boss3Log.filter((e) => e.event === 'hit').length, 1);
  // Revive resumes the same fight without paying a pip or re-resolving wave 1.
  assert.equal(engine.revive(), true);
  assert.equal(engine.mode, 'running');
  for (let i = 0; i < 20; i++) step(engine, dt, 500);
  assert.equal(engine.boss3Info.wavesCleared, 1);
  assert.equal(engine.boss3Info.pips, 0);
  assert.equal(events.filter((e) => e.type === 'death').length, 1);
});

test('BOSS 03 iPad arena: 7 lanes, 372 gap floor, 36 pips and clear under 75 s', () => {
  installWindow(1024);
  const { engine, events, time } = runClean(1024);
  assert.equal(engine.boss3Info.arena, 'ipad');
  assert.equal(events.some((e) => e.type === 'win'), true);
  assert.equal(engine.boss3Info.pips, 36);
  assert.ok(time < 75);
  const gates = engine.boss3Log.filter((e) => e.event === 'wave-spawn' && e.kind === 'gate');
  assert.equal(gates.length, 6);
  assert.equal(gates.every((e) => e.gap === 372), true);
  const locks = engine.boss3Log.filter((e) => e.event === 'wave-spawn' && e.kind === 'lock');
  assert.equal(locks.every((e) => (e.phase === 1 ? e.width === 68 : e.width === 136)), true);
  const schedule = boss3.boss3Schedule('ipad');
  assert.equal(engine.boss3Log.filter((e) => e.event === 'wave-spawn').every((e) => e.speed <= 1216), true);
  assert.ok(schedule.clearAt < 75);
});

test('BOSS 03 Reduce Motion and Calm Play keep timings and suppress shake/freeze', () => {
  for (const mode of ['rm', 'calm', 'both']) {
    installWindow(390);
    const opts = { reducedMotion: mode === 'rm' || mode === 'both', calm: mode === 'calm' || mode === 'both' };
    const { engine, events } = resetBoss(390, opts);
    // First wave still spawns at exactly 1.0 s with the same warning/speed.
    const dt = 1 / 60;
    for (let i = 0; i < 60; i++) step(engine, dt, 500);
    const h = engine.boss3Hazards.find((x) => x.wave === 1);
    assert.ok(h, `${mode}: wave spawned at 1.0 s`);
    assert.ok(Math.abs(h.spawnAt - 1.0) < 0.02);
    assert.equal(h.speed, 880);
    assert.equal(h.blockWidth, 68);
    assert.ok(Math.abs(h.impactAt - h.spawnAt - 0.8) < 1e-9);
    // Shake and freeze are ignored for boss3 under RM and/or Calm.
    engine.shakeWith(12, 150);
    engine.freeze(50);
    assert.equal(engine.shake, 0);
    assert.equal(engine.freezeTime, 0);
    assert.equal(engine.juiceState.lastShake, null);
    assert.equal(engine.juiceState.lastFreeze, null);
    // Timings are unchanged: stay in lane, hit happens at impactAt.
    let guard = 0;
    while (!events.some((e) => e.type === 'death') && guard++ < 400) step(engine, dt, 500);
    assert.equal(events.filter((e) => e.type === 'death').length, 1);
    assert.ok(engine.boss3Log.some((e) => e.event === 'safe-pause') === false);
    const info = engine.boss3Info;
    assert.equal(info.pips, 0);
    assert.equal(info.wavesCleared, 1);
  }
});
