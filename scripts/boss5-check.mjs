/**
 * BOSS 05 BOUNCE CORE checks (level 75).
 *
 * Deterministic (default): full fight timing log, gap cycle/move proof, speeds,
 * Calm Play / Reduce Motion path equality, pips/save helpers, crash + revive.
 * Real-time (--real-time): replays one full fight at 60 Hz wall-clock pacing.
 */
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const realTime = process.argv.includes('--real-time');
const tempDir = await mkdtemp(path.join(tmpdir(), 'neon-boss5-'));
const outfile = path.join(tempDir, 'boss5.mjs');
await build({
  stdin: {
    contents: `
      export { GameEngine } from './src/game/engine.ts';
      export { getLevel } from './src/game/levels.ts';
      export { PLAYER } from './src/game/config.ts';
      export { t } from './src/game/strings.ts';
      export * from './src/game/boss5.ts';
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
const {
  GameEngine,
  getLevel,
  PLAYER,
  t,
  BOSS5,
  BOSS5_PHASES,
  BOSS5_SAVE_KEYS,
  boss5BeatKind,
  boss5ExpectedDuration,
  boss5GapCentre,
  boss5GapCentrePhone,
  boss5OrbXAt,
  boss5VolleySide,
  boss5WallSlot,
  readBoss5IntroSeen,
  readBoss5Best,
  markBoss5IntroSeen,
  recordBoss5Best,
} = mod;

const LEVEL = getLevel(75);
const HIT_R = PLAYER.hitRadius;
const INSET = PLAYER.hazardInset;
const MIN_X = PLAYER.radius + PLAYER.sidePadding;
const DT = 1 / 60;
const failures = [];
const checks = [];
function check(ok, label, detail = '') {
  checks.push({ ok: Boolean(ok), label, detail });
  if (!ok) failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
}

function orbPos(orb, tau, W = 1000) {
  const m = BOSS5.orbBounceMargin;
  const lo = m;
  const hi = W - m;
  const range = hi - lo;
  const span = 2 * range;
  let q = (orb.x + orb.vx * tau - lo) % span;
  if (q < 0) q += span;
  return { x: lo + (q > range ? span - q : q), y: orb.y + orb.vy * tau };
}

function safeAt(engine, x, tau) {
  const py = engine.player.y;
  const W = engine.world.width;
  for (const w of engine.mechs.walls) {
    const wy = w.y + w.vy * tau;
    if (wy > py + w.h / 2 + HIT_R + 20) continue;
    if (Math.abs(wy - py) > w.h / 2 + HIT_R - INSET + 0.5) continue;
    let inside = false;
    for (const g of w.gaps) {
      if (Math.abs(x - g.centre) <= Math.max(0, g.width / 2 - (HIT_R - INSET) - 0.5)) {
        inside = true;
        break;
      }
    }
    if (!inside) return false;
  }
  for (const orb of engine.boss5Orbs || []) {
    const p = orbPos(orb, tau, W);
    const reach = HIT_R + orb.radius - INSET + 0.9;
    const dx = x - p.x;
    const dy = py - p.y;
    if (dx * dx + dy * dy <= reach * reach) return false;
  }
  return true;
}

function pathSafe(engine, cur, target, speed) {
  const dist = Math.abs(target - cur);
  const travel = dist / speed;
  const sign = Math.sign(target - cur);
  const horizon = 1.15;
  for (let tau = 0; tau <= horizon + 1e-9; tau += 1 / 60) {
    const pos = cur + sign * speed * Math.min(tau, travel);
    if (!safeAt(engine, pos, tau)) return tau;
  }
  return Infinity;
}

const autopilotTargets = new Map();

function bossControl(engine, speed = PLAYER.padSpeed, disable = false) {
  const W = engine.world.width;
  const cur = engine.player.x;
  if (disable) return { axis: cur > 120 ? -1 : 1, dragTargetX: null, snap: false };
  const key = engine;
  let target = autopilotTargets.get(key);
  const candidates = new Set();
  for (let x = MIN_X; x <= W - MIN_X; x += 16) candidates.add(x);
  candidates.add(W - MIN_X);
  candidates.add(cur);
  for (const w of engine.mechs.walls) {
    for (const g of w.gaps) candidates.add(g.centre);
  }
  const safeEnough = (x) => pathSafe(engine, cur, x, speed) === Infinity;
  if (target === undefined || !safeEnough(target)) {
    let best = null;
    let bestDist = Infinity;
    for (const x of candidates) {
      if (x < MIN_X || x > W - MIN_X) continue;
      if (!safeEnough(x)) continue;
      const d = Math.abs(x - cur);
      if (d < bestDist) {
        bestDist = d;
        best = x;
      }
    }
    if (best === null) {
      // No fully safe target: pick the one that survives longest.
      let bestTau = -1;
      for (const x of candidates) {
        if (x < MIN_X || x > W - MIN_X) continue;
        const t = pathSafe(engine, cur, x, speed);
        if (t > bestTau) {
          bestTau = t;
          best = x;
        }
      }
    }
    target = best ?? cur;
    autopilotTargets.set(key, target);
  }
  const dx = target - cur;
  if (Math.abs(dx) < 0.75) return { axis: 0, dragTargetX: null, snap: false };
  return { axis: Math.sign(dx), dragTargetX: null, snap: false };
}

function makeEngine() {
  const engine = new GameEngine();
  engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, LEVEL);
  engine.mercyTime = 0;
  engine.graceTime = 0;
  engine.freezeTime = 0;
  return engine;
}

async function runFight({ mode = 'normal', paced = false } = {}) {
  const engine = makeEngine();
  autopilotTargets.clear();
  if (mode === 'calm' || mode === 'both') {
    engine.setCalm(true);
    documentDataset('calm', 'true');
  }
  if (mode === 'reduce' || mode === 'both') {
    engine.setReducedMotion(true);
    documentDataset('reduceMotion', 'true');
  }
  const startedAt = performance.now();
  let frame = 0;
  let nextReport = 10;
  while (engine.mode === 'running' && engine.time < 140) {
    if (paced) {
      const due = startedAt + (frame * 1000) / 60;
      const wait = due - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
    const control = bossControl(engine);
    engine.update(DT, control);
    frame++;
    if (engine.mode === 'dying') break;
    if (paced && engine.time >= nextReport) {
      console.log(`  real-time ${engine.time.toFixed(1)} s: pips ${engine.boss5Pips}, phase ${engine.boss5Info.phase + 1}`);
      nextReport += 10;
    }
  }
  const wallMs = performance.now() - startedAt;
  autopilotTargets.clear();
  return {
    engine,
    mode,
    pips: engine.boss5Pips,
    result: engine.mode,
    time: engine.time,
    log: engine.boss5Log.slice(),
    wallMs,
    orbs: engine.boss5Orbs.length,
  };
}

function documentDataset() {}

function validateTiming(r) {
  const { log, time, pips, result } = r;
  check(result === 'won', `fight ends won (${time.toFixed(2)} s)`, `${result}, pips ${pips}`);
  check(pips === 48, 'total pips 48', String(pips));
  check(log.every((e) => e.event !== 'invariant-overlap'), 'no wall + orb overlap frame');
  check(log.every((e) => e.event !== 'spawn-deferred'), 'no deferred wall/volley spawn');

  const walls = log.filter((e) => e.event === 'wall-spawn');
  const volleys = log.filter((e) => e.event === 'volley-spawn');
  const wallExits = log.filter((e) => e.event === 'wall-exit');
  const volleyExits = log.filter((e) => e.event === 'volley-exit');
  const orbExits = log.filter((e) => e.event === 'orb-exit');
  const bounces = log.filter((e) => e.event === 'orb-bounce');
  const launches = log.filter((e) => e.event === 'orb-launch');
  const pipsLog = log.filter((e) => e.event === 'pip');
  const pauses = log.filter((e) => e.event === 'phase-pause');

  check(walls.length === 24 && volleys.length === 24, '24 walls + 24 volleys', `${walls.length}/${volleys.length}`);
  check(wallExits.length === 24 && volleyExits.length === 24, '24 wall exits + 24 volley exits');
  check(launches.length === 48 && orbExits.length === 48, '48 orb launches + 48 orb exits', `${launches.length}/${orbExits.length}`);
  check(pipsLog.length === 48, '48 pip events');
  check(pauses.length === 2, 'two 1.0 s phase pauses', pauses.map((p) => p.pause).join(','));

  const gaps = [176, 168, 160];
  const speeds = [900, 980, 1060];
  const cycle = ['B', 'C', 'B', 'A', 'B', 'C', 'B', 'A'];
  const phone = { A: 108, B: 160, C: 212 };
  const wallCount = [0, 0, 0];
  let gapOk = true;
  let centreOk = true;
  let speedOk = true;
  for (const w of walls) {
    const ph = Number(w.phase) - 1;
    const idx = wallCount[ph]++;
    if (w.slot !== cycle[idx]) gapOk = false;
    if (Math.abs(Number(w.gap) - gaps[ph]) > 1) gapOk = false;
    if (Math.abs(Number(w.phoneCentre) - phone[w.slot]) > 1e-6) centreOk = false;
    if (Number(w.speed) !== speeds[ph]) speedOk = false;
  }
  check(gapOk && wallCount.every((n) => n === 8), 'fixed B,C,B,A cycle and 176/168/160 gaps (+/-1)');
  check(centreOk, 'gap centres 108 / 160 / 212 phone px');
  check(speedOk, 'wall speeds 900 / 980 / 1060 (<= 1068)');
  check(launches.every((e) => Number(e.x) === 500 && Number(e.y) === -14 && Math.abs(Number(e.vx)) === [300, 340, 380][Number(e.phase) - 1] && Number(e.vy) === [600, 640, 680][Number(e.phase) - 1]), 'orb launch x=500 y=-14 and phase speeds');
  check(orbExits.every((e) => Number(e.y) > 1014 - 1e-6 && Number(e.x) >= 14 - 1e-6 && Number(e.x) <= 986 + 1e-6), 'orbs exit at y>1014 inside x=14..986');
  check(bounces.every((e) => e.x === 14 || e.x === 986), 'orb bounces at x=14 / W-14', `${bounces.length} bounces`);
  check(launches.every((e) => e.side === 'right' || e.side === 'left'), 'orb launch sides logged');

  const volleysById = new Map(volleys.map((v) => [v.volleyId, v]));
  let volleyOk = true;
  for (const v of volleys) {
    const ph = Number(v.phase) - 1;
    const sideIdx = Math.floor((Number(v.beat) - 2) / 2);
    const expectedSide = sideIdx % 2 === 0 ? 'right' : 'left';
    if (v.side !== expectedSide) volleyOk = false;
    if (Number(v.orbs) !== [1, 2, 3][ph]) volleyOk = false;
    const exits = orbExits.filter((e) => e.volleyId === v.volleyId);
    if (exits.length !== [1, 2, 3][ph]) volleyOk = false;
    const launch = launches.filter((e) => e.volleyId === v.volleyId);
    if (launch.length !== [1, 2, 3][ph]) volleyOk = false;
    for (let i = 1; i < launch.length; i++) {
      if (Math.abs(launch[i].t - launch[i - 1].t - 0.24) > 0.02) volleyOk = false;
    }
  }
  check(volleyOk, 'volleys alternate sides from right and 0.24 s launch spacing');

  const finOns = log.filter((e) => e.event === 'fin-on');
  let finOk = finOns.length === 24;
  let finDetail = `${finOns.length} fin cues`;
  for (const f of finOns) {
    const nextVolley = volleys.find((v) => v.t >= f.t - 1e-6);
    if (!nextVolley || nextVolley.side !== f.side) {
      finOk = false;
      finDetail = `fin ${f.side} at ${f.t.toFixed(3)} has no matching volley`;
      break;
    }
    const lead = nextVolley.t - f.t;
    if (lead < 0.56 || lead > 0.63) {
      finOk = false;
      finDetail = `fin cue lead ${lead.toFixed(3)} s at ${f.t.toFixed(3)}`;
      break;
    }
  }
  check(finOk, 'fin cue lights 0.6 s before each volley on the launch side', finDetail);
  const finOffs = log.filter((e) => e.event === 'fin-off');
  check(finOffs.length >= 24, 'fins reset to dark at phase start and after launches', `${finOffs.length} fin-off events`);

  // Every volley starts after the previous wall left the bottom edge.
  let afterWallOk = true;
  let afterOrbsOk = true;
  let firstFail = '';
  for (const v of volleys) {
    const exitsBefore = wallExits.filter((e) => e.t <= v.t + 1e-6);
    const lastWallExit = exitsBefore.reduce((m, e) => Math.max(m, e.t), -Infinity);
    if (!Number.isFinite(lastWallExit) || v.t < lastWallExit - 1e-6) {
      afterWallOk = false;
      firstFail ||= `volley ${v.volleyId} at ${v.t.toFixed(3)} before wall exit ${lastWallExit}`;
    }
  }
  for (const w of walls) {
    const exitsBefore = volleyExits.filter((e) => e.t <= w.t + 1e-6);
    const lastOrbExit = exitsBefore.reduce((m, e) => Math.max(m, e.t), -Infinity);
    if (Number.isFinite(lastOrbExit) && w.t < lastOrbExit - 1e-6) {
      afterOrbsOk = false;
      firstFail ||= `wall ${w.wallId} at ${w.t.toFixed(3)} before orb exit ${lastOrbExit}`;
    }
  }
  check(afterWallOk, 'every volley starts after the last wall left the bottom edge', firstFail);
  check(afterOrbsOk, 'every orb left before the next wall entered', firstFail);

  // No wall interval overlaps an orb/volley interval in time.
  let overlapOk = true;
  for (const w of walls) {
    const we = wallExits.find((e) => e.wallId === w.wallId);
    if (!we) continue;
    for (const v of volleys) {
      const ve = volleyExits.find((e) => e.volleyId === v.volleyId);
      if (!ve) continue;
      if (w.t < ve.t - 1e-6 && v.t < we.t - 1e-6) overlapOk = false;
    }
  }
  check(overlapOk, 'no frame has a wall and an orb on screen together');

  // Phase pips: 16 each, alternating wall/volley, in order, no fake pips.
  let pipOk = true;
  const phasePips = [0, 0, 0];
  for (let i = 0; i < pipsLog.length; i++) {
    const p = pipsLog[i];
    phasePips[Number(p.phase) - 1]++;
    if (Number(p.pips) !== i + 1) pipOk = false;
    if (p.kind !== (i % 2 === 0 ? 'wall' : 'volley')) pipOk = false;
    if (Number(p.beat) !== ((i % 16) + 1)) pipOk = false;
  }
  check(pipOk && phasePips.every((n) => n === 16), '+1 pip only on clean wall pass / cleared volley, 16 per phase');
  const clear = log.find((e) => e.event === 'boss-clear');
  check(Boolean(clear) && Number(clear.pips) === 48, 'boss-clear at 48 pips');
  check(time >= 88 && time <= 100, 'fight duration about 90 s', `${time.toFixed(2)} s (expected ${boss5ExpectedDuration().toFixed(2)} s)`);
}

// ---------------------------------------------------------------------------
// 1. Deterministic full fight + mode invariance
// ---------------------------------------------------------------------------
console.log('BOSS 05 BOUNCE CORE checks');
console.log(`Expected clean-fight duration ${boss5ExpectedDuration(1000).toFixed(2)} s`);

const normal = await runFight({ mode: 'normal' });
validateTiming(normal);
const phaseTimes = [0, 1, 2].map((p) => {
  const pip = normal.log.filter((e) => e.event === 'pip' && Number(e.phase) === p + 1).at(-1);
  return pip ? `${(p + 1)}:${Number(pip.t).toFixed(2)}s` : `${p + 1}:-`;
});
console.log(`  phase completion times: ${phaseTimes.join(', ')}`);

const calm = await runFight({ mode: 'calm' });
const reduce = await runFight({ mode: 'reduce' });
const both = await runFight({ mode: 'both' });
const geometrySig = (log) =>
  log
    .filter((e) => ['wall-spawn', 'wall-exit', 'volley-spawn', 'volley-exit', 'orb-launch', 'orb-exit', 'orb-bounce', 'pip', 'phase-pause', 'boss-clear'].includes(e.event))
    .map((e) => JSON.stringify(e))
    .join('\n');
check(calm.result === 'won' && calm.pips === 48, 'Calm Play completes the same 48-pip fight');
check(reduce.result === 'won' && reduce.pips === 48, 'Reduce Motion completes the same 48-pip fight');
check(both.result === 'won' && both.pips === 48, 'Calm + Reduce Motion completes the same fight (Reduce Motion wins)');
const sigNormal = geometrySig(normal.log);
check(geometrySig(calm.log) === sigNormal, 'Calm Play keeps exact wall/orb paths, speeds and gaps');
check(geometrySig(reduce.log) === sigNormal, 'Reduce Motion keeps exact wall/orb paths, speeds and gaps');
check(geometrySig(both.log) === sigNormal, 'Calm + Reduce Motion keeps exact wall/orb paths, speeds and gaps');
check(normal.engine.calmActive === false && calm.engine.calmActive === true, 'Calm flag wired on the engine');

// Reduce Motion wins for extras: engine extras off with calm or reduced; death fx suppressed.
function deathExtras({ calmOn, reduceOn }) {
  const engine = makeEngine();
  engine.setCalm(calmOn);
  engine.setReducedMotion(reduceOn);
  // Stand far left of the first gap (B, centre 500.5) and let the wall hit.
  engine.player.x = 100;
  let died = false;
  for (let i = 0; i < 600 && !died; i++) {
    engine.update(DT, { axis: 0, dragTargetX: null, snap: false });
    if (engine.mode === 'dying') died = true;
  }
  return {
    died,
    shake: engine.shakePeak,
    particles: engine.particles.items.length,
  };
}
const extrasNormal = deathExtras({ calmOn: false, reduceOn: false });
const extrasCalm = deathExtras({ calmOn: true, reduceOn: false });
const extrasReduce = deathExtras({ calmOn: false, reduceOn: true });
const extrasBoth = deathExtras({ calmOn: true, reduceOn: true });
check(extrasNormal.died && extrasCalm.died && extrasReduce.died && extrasBoth.died, 'death test reached the wall');
check(extrasNormal.shake > 0 && extrasNormal.particles > 0, 'normal death keeps live shake/particles');
check(extrasCalm.shake === 0 && extrasCalm.particles === 0, 'Calm Play turns death shake/particles off');
check(extrasReduce.shake === 0 && extrasReduce.particles === 0, 'Reduce Motion turns death shake/particles off');
check(extrasBoth.shake === 0 && extrasBoth.particles === 0, 'Calm + Reduce Motion: Reduce Motion wins, extras off');

// ---------------------------------------------------------------------------
// 2. Gap and move proof
// ---------------------------------------------------------------------------
const centres = ['A', 'B', 'C'].map((s) => boss5GapCentrePhone(boss5GapCentre(s, 1000), 1000));
check(JSON.stringify(centres) === JSON.stringify([108, 160, 212]), 'gap centres map to phone 108 / 160 / 212', centres.join('/'));
const cycle = Array.from({ length: 8 }, (_, i) => boss5WallSlot(i * 2));
check(cycle.join(',') === 'B,C,B,A,B,C,B,A', '8-wall gap cycle B,C,B,A,B,C,B,A', cycle.join(','));
const order = [160, 212, 160, 108, 160, 212, 160, 108];
let stepMax = 0;
let stepMin = Infinity;
for (let i = 1; i < order.length; i++) {
  const d = Math.abs(order[i] - order[i - 1]);
  stepMax = Math.max(stepMax, d);
  stepMin = Math.min(stepMin, d);
}
check(stepMin === 52 && stepMax === 52, 'one slot step = 52 px between wall gaps', `${stepMin}/${stepMax}`);
check(stepMax * 2 + PLAYER.radius * 2 <= 160, 'move proof: 104 px + player width 48 <= min gap 160', `${stepMax * 2 + PLAYER.radius * 2}`);
const reachable = boss5GapCentre('A', 1000) - boss5GapCentre('C', 1000);
check(Math.abs(reachable) === 104, 'widest gap centre move = 104 px (2 slots)', String(reachable));
const wallMove = BOSS5_PHASES.map((p) => p.wallSpeed);
check(JSON.stringify(wallMove) === JSON.stringify([900, 980, 1060]) && wallMove.every((s) => s <= BOSS5.specSpeedCap && s <= BOSS5.liveSpeedCap), 'all wall speeds <= 1068 and <= live cap 1400');

// ---------------------------------------------------------------------------
// 3. Orbs and paths helpers
// ---------------------------------------------------------------------------
check(boss5OrbXAt(500, 486, 14, 2.0, 1000) === 500, 'orb bounce helper is symmetric (one full span returns to 500)');
const orbSamples = Array.from({ length: 200 }, (_, i) => boss5OrbXAt(500, 380, 14, i * 0.05, 1000));
check(orbSamples.every((x) => x >= 14 - 1e-9 && x <= 986 + 1e-9), 'orb helper never leaves x=14..986');
const firstSides = [1, 3, 5].map((b) => boss5VolleySide(b));
check(firstSides.join(',') === 'right,left,right', 'first volley goes right, then alternates', firstSides.join(','));
check(boss5BeatKind(0) === 'wall' && boss5BeatKind(1) === 'volley', 'phase starts with a wall');

// ---------------------------------------------------------------------------
// 4. Pips and saves (fresh save, intro once, best only rises)
// ---------------------------------------------------------------------------
const store = new Map();
const memoryStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.window = { localStorage: memoryStorage };
globalThis.localStorage = memoryStorage;
check(JSON.stringify(BOSS5_SAVE_KEYS) === JSON.stringify({ intro: 'nd.boss5Intro', best: 'nd.boss5Best' }), 'only two BOSS 05 save keys');
check(BOSS5_SAVE_KEYS.intro === 'nd.boss5Intro' && BOSS5_SAVE_KEYS.best === 'nd.boss5Best', 'save key names nd.boss5Intro / nd.boss5Best');
check(!readBoss5IntroSeen() && readBoss5Best() === 0, 'fresh save has 0 pips and intro unseen');
check(markBoss5IntroSeen() === true && readBoss5IntroSeen() === true, 'nd.boss5Intro set after the intro card shows');
check(markBoss5IntroSeen() === false, 'intro stays seen once set');
check(recordBoss5Best(17) === 17 && readBoss5Best() === 17, 'best pips save 17');
check(recordBoss5Best(9) === 17 && readBoss5Best() === 17, 'best pips never go down');
check(recordBoss5Best(48) === 48 && readBoss5Best() === 48, 'best pips rise to 48');
check(recordBoss5Best(100) === 48 && readBoss5Best() === 48, 'best pips clamp at 48');
check(store.get('nd.boss5Intro') === '1' && store.has('nd.boss5Best') && store.size === 2, 'no other keys written by save helpers (live bool = 1)', [...store.keys()].join(','));

// Crash + revive keeps pips and pays 0 for the failed beat.
{
  const engine = makeEngine();
  autopilotTargets.clear();
  let sawOnePip = false;
  let diedAt = 0;
  for (let i = 0; i < 60 * 20; i++) {
    const pips = engine.boss5Pips;
    const control = pips >= 1 ? bossControl(engine, PLAYER.padSpeed, true) : bossControl(engine);
    engine.update(DT, control);
    if (engine.boss5Pips === 1) sawOnePip = true;
    if (engine.mode === 'dying') {
      diedAt = engine.time;
      break;
    }
  }
  const pipsBefore = engine.boss5Pips;
  check(sawOnePip && engine.mode === 'dying', 'crash test dies after earning pips', `pips ${pipsBefore}, at ${diedAt.toFixed(2)} s`);
  check(pipsBefore >= 1, 'pip count held at crash');
  check(engine.boss5Log.filter((e) => e.event === 'pip').length === pipsBefore, 'crash itself adds no pip');
  const revived = engine.revive();
  check(revived === true && engine.mode === 'running', 'revive resumes the same fight');
  check(engine.boss5Pips === pipsBefore, 'revive removes no pip and adds no pip', `${pipsBefore} -> ${engine.boss5Pips}`);
  check(engine.boss5Info.active === true, 'boss state kept across revive');
  // Let the interrupted beat leave: it must pay 0 and log beat-fail.
  let failedBeat = null;
  for (let i = 0; i < 60 * 8 && !failedBeat; i++) {
    engine.update(DT, bossControl(engine));
    if (engine.mode === 'dying') break;
    failedBeat = engine.boss5Log.filter((e) => e.event === 'beat-fail').at(-1) || null;
  }
  check(Boolean(failedBeat) && failedBeat.earned !== true, 'failed beat logs beat-fail and pays 0', JSON.stringify(failedBeat));
  check(engine.boss5Pips === pipsBefore, 'failed beat after revive pays 0 pips', `${pipsBefore} -> ${engine.boss5Pips}`);
  autopilotTargets.clear();
}

// ---------------------------------------------------------------------------
// 5. Strings (EN + zh-Hans) and static UI/CSS checks
// ---------------------------------------------------------------------------
const strings = {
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
let stringsOk = true;
for (const [k, [en, zh]] of Object.entries(strings)) {
  if (t(`boss5.${k}`, 'en') !== en || t(`boss5.${k}`, 'zh') !== zh) stringsOk = false;
}
check(stringsOk, 'boss5.* EN + zh-Hans strings exact');

const html = await readFile(path.join(root, 'index.html'), 'utf8');
const css = await readFile(path.join(root, 'src/style.css'), 'utf8');
const ui = await readFile(path.join(root, 'src/ui/ui.ts'), 'utf8');
const game = await readFile(path.join(root, 'src/game/game.ts'), 'utf8');
const renderer = await readFile(path.join(root, 'src/game/renderer.ts'), 'utf8');
const engineSrc = await readFile(path.join(root, 'src/game/engine.ts'), 'utf8');
const pipCount = (html.match(/<i><\/i>/g) || []).length;
check(html.includes('id="boss-hud"') && html.includes('id="boss-bar"') && pipCount >= 48, 'boss HUD markup has 3 x 16 pips');
check(html.includes('id="intro-boss"') && html.includes('id="intro-boss-sub"') && html.includes('id="intro-boss-tip"'), 'boss intro markup present');
check(css.includes('.boss-hud__bar') && css.includes('width: 240px') && css.includes('height: 12px') && css.includes('width: 480px') && css.includes('height: 16px'), 'HUD bar 240x12 phone / 480x16 iPad');
check(css.includes('#ff3ea5') && css.includes('#2b2456') && css.includes('#14102e') && css.includes('#a9a3c9'), 'boss HUD palette colors present');
check(css.includes('boss5-core-hit') && css.includes('120ms') && css.includes("data-calm='true'") && css.includes("data-reduce-motion='true'"), 'core hit 120 ms and calm/reduce-motion overrides');
check(css.includes('boss5-intro-in') && css.includes('translateY(8px)') && css.includes('boss5-intro-calm'), 'intro 160 ms fade + 8 px slide and calm fade');
check(css.includes('.campaign-banner.banner--boss') && css.includes('160ms') && css.includes('transition: none'), 'phase banner 160 ms fade and Reduce Motion instant');
check(ui.includes('showBossPhaseBanner') && ui.includes('1000)'), 'phase banner lasts 1.0 s');
check(ui.includes('resetBossHud') && ui.includes('is-lost') && ui.includes('is-earn'), 'HUD pip states wired');
check(game.includes("readBool('nd.calmPlay', false)") && game.includes('this.engine.setCalm') && game.includes('this.renderer.setCalm'), 'Calm Play read-only hook wired');
check(renderer.includes('drawBoss5') && renderer.includes('BOSS5.trailLength') && renderer.includes('BOSS5.trailAlpha') && renderer.includes('trailOn = !this.reducedMotion && !this.calm'), 'orb renderer trail 24 px / alpha 0.35 off in calm & Reduce Motion');
check(engineSrc.includes('boss5Orbs') && engineSrc.includes('boss5Log'), 'engine exposes boss orbs and timing log');
check((engineSrc.match(/nd\.boss5[A-Za-z]*/g) || []).every((k) => ['nd.boss5Intro', 'nd.boss5Best'].includes(k)), 'only nd.boss5Intro / nd.boss5Best referenced in engine');
const bossSrc = await readFile(path.join(root, 'src/game/boss5.ts'), 'utf8');
const gameKeys = [...(bossSrc.match(/nd\.boss5[A-Za-z]*/g) || []), ...(game.match(/nd\.boss5[A-Za-z]*/g) || [])];
check(gameKeys.every((k) => ['nd.boss5Intro', 'nd.boss5Best'].includes(k)), 'only two new BOSS 05 keys in source');
check(await readFile(path.join(root, 'src/config/flags.ts'), 'utf8').then((s) => /DEV_TOOLS_ENABLED\s*=\s*devToolsSetting/.test(s)), 'DEV_TOOLS_ENABLED stays build-switched');

// ---------------------------------------------------------------------------
// 6. Optional real-time run
// ---------------------------------------------------------------------------
if (realTime) {
  console.log('Real-time run (60 Hz wall-clock pacing, ~92 s)...');
  const rt = await runFight({ mode: 'normal', paced: true });
  validateTiming(rt);
  console.log(`  real-time wall clock: ${(rt.wallMs / 1000).toFixed(2)} s; engine time: ${rt.time.toFixed(2)} s`);
  check(Math.abs(rt.wallMs / 1000 - rt.time) <= 4, 'real-time wall clock matches fight time within 4 s', `${(rt.wallMs / 1000).toFixed(2)} vs ${rt.time.toFixed(2)}`);
}

await rm(tempDir, { recursive: true, force: true });
console.log(`\n${checks.filter((c) => c.ok).length}/${checks.length} checks passed`);
if (failures.length) {
  console.error(`BOSS 05 CHECK FAILED (${failures.length})`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('BOSS 05 CHECK PASSED');
