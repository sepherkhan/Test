import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const tempDir = await mkdtemp(path.join(tmpdir(), 'neon-boss3-check-'));
const outfile = path.join(tempDir, 'boss3-check.mjs');
await build({
  stdin: {
    contents: `
      export * as boss3 from './src/game/boss3.ts';
      export * as levels from './src/game/levels.ts';
      export * as strings from './src/game/strings.ts';
      export { GameEngine } from './src/game/engine.ts';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  outfile,
  logLevel: 'silent',
});

const mod = await import(pathToFileURL(outfile).href);
const { boss3: b3, levels, strings, GameEngine } = mod;

function fail(message) {
  throw new Error(`BOSS 03 check failed: ${message}`);
}
function ok(cond, message) {
  if (!cond) fail(message);
}

const store = new Map();
function installWindow(innerWidth) {
  globalThis.window = {
    innerWidth,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    },
  };
}
const ctl = (x) => ({ axis: 0, dragTargetX: x, snap: true });

function resetBoss(innerWidth, opts = {}) {
  globalThis.window.innerWidth = innerWidth;
  const events = [];
  const engine = new GameEngine({
    reducedMotion: opts.reducedMotion ?? false,
    onEvent: (e) => events.push(e),
  });
  engine.setReducedMotion(opts.reducedMotion ?? false);
  engine.setCalm(opts.calm ?? false);
  engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, levels.getLevel(45));
  return { engine, events };
}

function runClean(innerWidth, opts = {}) {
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
        target = b3.boss3LaneBounds(safeLane, info.arena, 1000).centre;
      } else {
        target = live.gapX + live.gapWidth / 2;
      }
    }
    engine.update(dt, ctl(target));
    if (events.some((e) => e.type === 'win')) break;
    ok(!events.some((e) => e.type === 'death'), 'clean bot died');
  }
  ok(events.filter((e) => e.type === 'win').length === 1, `${innerWidth}: boss clear win event`);
  return { engine, events, time: engine.time };
}

// 1. Level row, speed cap, pips, strings and save keys.
const l45 = levels.getLevel(45);
ok(l45.boss3 === true && l45.target === 75 && l45.gauntlet === null, 'L45 level row');
ok(l45.name === 'LOCK CORE' && l45.nameZh === '锁定核心', 'L45 names');
ok(b3.BOSS3.totalPips === 36 && b3.BOSS3.pipsPerPhase === 12 && b3.BOSS3.waves === 36, '36 pips / 3x12');
const expectedStrings = {
  'boss3.name': ['Lock Core', '锁定核心'],
  'boss3.p1': ['Mark', '标记'],
  'boss3.p2': ['Wide', '宽锁'],
  'boss3.p3': ['Mix', '混合'],
  'boss3.intro': ['Lock Core. Leave the marked lane.', '锁定核心。离开被标记的轨道。'],
  'boss3.clear': ['The core is still.', '核心已静止。'],
  'boss3.phase': ['Phase {n}', '第 {n} 阶段'],
  'boss3.crash': ['The lock caught you.', '锁定击中了。'],
};
for (const [key, [en, zh]] of Object.entries(expectedStrings)) {
  ok(strings.t(key, 'en') === en && strings.t(key, 'zh') === zh, `string ${key}`);
}
console.log('PASS level 45, 36 pips, EN/zh strings');

// 2. Speeds, widths, free spans and lane geometry.
for (const phase of b3.BOSS3_PHASES) ok(phase.speed <= 1216, `P${phase.phase} speed ${phase.speed}`);
ok(b3.boss3PillarWidth(1) === 68 && b3.boss3PillarWidth(2) === 136 && b3.boss3PillarWidth(3) === 136, 'pillar widths');
for (const arena of ['phone', 'ipad']) {
  const floor = b3.BOSS3_ARENAS[arena].gapFloor;
  const expectedFloor = arena === 'phone' ? 172 : 372;
  ok(floor === expectedFloor, `${arena} floor`);
  for (const phase of [1, 2, 3]) ok(b3.boss3FreeSpan(phase, arena, 'lock') >= floor, `${arena} P${phase} free span`);
  ok(b3.boss3FreeSpan(3, arena, 'gate') >= floor, `${arena} gate gap`);
  for (const side of ['left', 'right']) {
    const geo = b3.boss3GateGeometry(side, arena, 1000);
    ok(geo.gapWidth >= floor, `${arena} gate ${side} gap`);
  }
}
ok(b3.boss3FreeSpan(1, 'phone') >= 275, 'P1 phone free span >= 275');
ok(b3.boss3FreeSpan(2, 'phone') >= 207, 'P2 phone free span >= 207');
ok(b3.boss3FreeSpan(3, 'phone') >= 172, 'P3 phone free span >= 172');
const lock1 = b3.boss3LockLanes(1, 'phone');
const lock5 = b3.boss3LockLanes(5, 'phone');
ok(lock1.join() === '1,2' && lock5.join() === '4,5', 'edge lock lanes toward centre');
ok(b3.boss3LockLanes(1, 'ipad').join() === '1,2' && b3.boss3LockLanes(7, 'ipad').join() === '6,7', 'iPad edge lock lanes');
console.log('PASS speeds <= 1216, widths 68/136, free spans >= 172 / 372');

// 3. Schedule determinism, warnings, gaps and P3 alternation.
for (const arena of ['phone', 'ipad']) {
  const s = b3.boss3Schedule(arena);
  ok(JSON.stringify(s) === JSON.stringify(b3.boss3Schedule(arena)), 'deterministic schedule');
  ok(s.waves.length === 36, '36 waves');
  ok(s.clearAt < 75, `${arena} clearAt ${s.clearAt} < 75`);
  let prevImpact = -Infinity;
  for (const w of s.waves) {
    const p = b3.boss3Phase(w.phase);
    ok(w.speed === p.speed && w.speed <= 1216, `wave ${w.wave} speed`);
    ok(w.time >= prevImpact - 1e-9, `wave ${w.wave} arrives after previous pillar plane crossing`);
    ok(w.impactAt === w.time + w.warning, `wave ${w.wave} impact`);
    prevImpact = w.impactAt;
    if (w.phase === 1) ok(w.kind === 'lock' && w.warning === 0.8 && w.width === 68 && w.lanesCovered === 1, 'P1 wave');
    if (w.phase === 2) ok(w.kind === 'lock' && w.warning === 0.9 && w.width === 136 && w.lanesCovered === 2, 'P2 wave');
    if (w.phase === 3) {
      const kind = w.wave % 2 === 0 ? 'gate' : 'lock';
      ok(w.kind === kind, `P3 wave ${w.wave} alternates`);
      if (w.kind === 'gate') ok(w.warning === 0.7 && w.gapWidth >= b3.BOSS3_ARENAS[arena].gapFloor, 'P3 gate');
      else ok(w.warning === 0.85 && w.width === 136 && w.lanesCovered === 2, 'P3 lock');
    }
  }
  for (let i = 1; i < 12; i++) ok(Math.abs(s.waves[i].time - s.waves[i - 1].time - 1.1) < 1e-9, 'P1 1.1 s gap');
  for (let i = 12; i < 24; i++) ok(Math.abs(s.waves[i].time - s.waves[i - 1].time - 1.2) < 1e-9, 'P2 1.2 s gap');
  for (let i = 24; i < 36; i++) ok(Math.abs(s.waves[i].time - s.waves[i - 1].time - 1.0) < 1e-9, 'P3 1.0 s gap');
  ok(Math.abs(s.clearAt - (s.lastImpactAt + 1.0 + 0.2)) < 1e-9, 'safe pause + 200 ms fade');
}
console.log('PASS fixed 3-phase schedule, P3 alternates lock/gate, clear fits inside 75 s');

// 4. Engine clean runs on phone and iPad.
installWindow(390);
const phone = runClean(390);
const pInfo = phone.engine.boss3Info;
ok(pInfo.pips === 36 && pInfo.wavesCleared === 36 && pInfo.finished, 'phone clean run pips/finish');
ok(phone.time < 75, `phone clean run time ${phone.time} < 75`);
ok(phone.events.filter((e) => e.type === 'death').length === 0, 'phone clean run no death');
ok(phone.engine.boss3Log.filter((e) => e.event === 'wave-spawn').length === 36, 'phone 36 spawns');
const pClear = phone.engine.boss3Log.find((e) => e.event === 'boss-clear');
ok(pClear && pClear.pips === 36, 'boss-clear log pips');
const phoneSchedule = b3.boss3Schedule('phone');
ok(Math.abs(phone.time - phoneSchedule.clearAt) < 0.05, 'phone clear timing matches schedule');
installWindow(1024);
const ipad = runClean(1024);
ok(ipad.engine.boss3Info.arena === 'ipad' && ipad.engine.boss3Info.pips === 36, 'iPad clean run');
ok(ipad.time < 75, `iPad clean run time ${ipad.time} < 75`);
ok(
  ipad.engine.boss3Log.filter((e) => e.event === 'wave-spawn' && e.kind === 'gate').every((e) => e.gap === 372),
  'iPad gate gap 372',
);
console.log(`PASS engine clean runs: phone ${phone.time.toFixed(2)} s / iPad ${ipad.time.toFixed(2)} s, 36/36 pips`);

// 5. Read once, no re-aim, pause keeps remaining warning, hit + revive.
installWindow(390);
{
  const { engine, events } = resetBoss(390);
  const dt = 1 / 60;
  for (let i = 0; i < 61; i++) engine.update(dt, ctl(500));
  const h1 = engine.boss3Hazards.find((h) => h.wave === 1);
  ok(h1 && h1.lane === 3 && h1.lanes.join() === '3' && h1.blockWidth === 68, 'wave 1 marks lane 3 once');
  const x0 = h1.blockX;
  const lane5 = b3.boss3LaneBounds(5, 'phone', 1000).centre;
  engine.update(dt, ctl(lane5));
  ok(h1.lane === 3 && h1.blockX === x0, 'lock did not re-aim after player left');
  const rem1 = engine.boss3Info.remainingWarning;
  const lead1 = h1.leadY;
  for (let i = 0; i < 90; i++) engine.update(0, { axis: 0, dragTargetX: null, snap: false });
  ok(Math.abs(engine.boss3Info.remainingWarning - rem1) < 1e-6, 'pause keeps warning');
  ok(Math.abs(h1.leadY - lead1) < 1e-6, 'pause keeps pillar');
  while (!h1.resolved) engine.update(dt, ctl(lane5));
  ok(h1.clean && engine.boss3Info.pips === 1 && !events.some((e) => e.type === 'death'), 'leaving lane is safe');
  ok(Math.abs(h1.leadY - 850) < 1e-6, 'pillar reaches plane at impact');
}
{
  const { engine, events } = resetBoss(390);
  const dt = 1 / 60;
  let guard = 0;
  while (!events.some((e) => e.type === 'death') && guard++ < 400) engine.update(dt, ctl(500));
  ok(events.filter((e) => e.type === 'death').length === 1, 'standing in lock crashes once');
  ok(engine.boss3Info.pips === 0 && engine.boss3Info.wavesCleared === 1, 'crash awards no pip');
  ok(engine.revive() === true, 'normal revive succeeds');
  for (let i = 0; i < 20; i++) engine.update(dt, ctl(500));
  ok(engine.boss3Info.wavesCleared === 1 && !events.some((e) => e.type === 'win'), 'revive continues same fight');
}
console.log('PASS lock read once / no re-aim / pause freezes warning / crash+revive');

// 6. Calm Play and Reduce Motion keep timing, suppress shake/freeze.
for (const [label, opts] of [
  ['RM', { reducedMotion: true }],
  ['Calm', { calm: true }],
  ['RM+Calm', { reducedMotion: true, calm: true }],
]) {
  const { engine, events } = resetBoss(390, opts);
  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) engine.update(dt, ctl(500));
  const h = engine.boss3Hazards.find((x) => x.wave === 1);
  ok(h && Math.abs(h.spawnAt - 1.0) < 0.02 && h.speed === 880 && Math.abs(h.impactAt - h.spawnAt - 0.8) < 1e-9, `${label} timing`);
  engine.shakeWith(12, 150);
  engine.freeze(50);
  ok(engine.shake === 0 && engine.freezeTime === 0, `${label} no shake/freeze`);
  let guard = 0;
  while (!events.some((e) => e.type === 'death') && guard++ < 400) engine.update(dt, ctl(500));
  ok(events.filter((e) => e.type === 'death').length === 1, `${label} hit timing`);
}
console.log('PASS Reduce Motion / Calm Play static and timing-safe');

// 7. Save keys.
installWindow(390);
store.clear();
ok(b3.readBoss3IntroSeen() === false && b3.markBoss3IntroSeen() === true && b3.markBoss3IntroSeen() === false, 'intro plays once');
ok(b3.readBoss3IntroSeen() === true, 'intro flag persisted');
ok(b3.recordBoss3Best(7) === 7 && b3.recordBoss3Best(3) === 7 && b3.recordBoss3Best(99) === 36, 'best pips clamp/max');
ok([...store.keys()].sort().join() === 'nd.boss3Best,nd.boss3Intro', 'only boss3 save keys written');
console.log('PASS save keys nd.boss3Intro / nd.boss3Best');

delete globalThis.window;
await rm(tempDir, { recursive: true, force: true });
console.log('BOSS 03 LOCK CORE check: ALL PASS');
