import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const tempDir = await mkdtemp(path.join(tmpdir(), 'neon-bot-'));
const outfile = path.join(tempDir, 'engine.mjs');
await build({
  stdin: {
    contents: `
      export { GameEngine } from './src/game/engine.ts';
      export { boss4Schedule } from './src/game/boss4.ts';
      export { getLevel, LEVELS_TABLE, MAX_LEVEL, LATE_LEVEL_START, GENTLE_LEVEL_START, LEVEL_SPEED_CAP, FAIR_GAP_FLOOR_PX, BOSS_SLOTS } from './src/game/levels.ts';
      export { speedFor, intervalFor, infiniteEnergyFor, openingIntervalAt, infiniteOpeningSpawnTimes } from './src/game/spawner.ts';
      export { PLAYER } from './src/game/config.ts';
      export { MECH } from './src/game/mechanics.ts';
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
const { GameEngine, getLevel, PLAYER, MECH, MAX_LEVEL, LATE_LEVEL_START, FAIR_GAP_FLOOR_PX, LEVEL_SPEED_CAP, boss4Schedule } = mod;

/** Bot pass bars. Every late-level pass needs all seeds; the new-player bot needs 16/20. */
const BOT_BARS = Object.freeze({
  campaignPerLevel: 20,
  runCapSeconds: 180,
  infiniteNewMinPass: 16,
});

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HIT_R = PLAYER.hitRadius;
const INSET = PLAYER.hazardInset;
const MIN_X = PLAYER.radius + PLAYER.sidePadding;

function visible(seen, key, now, reaction) {
  if (!seen.has(key)) seen.set(key, now);
  return seen.get(key) <= now - reaction + 1e-9;
}

function bouncePos(pos, vx, t, w, fieldW) {
  const span = fieldW - w + 16;
  if (span <= 0) return 0;
  const min = -8 + w / 2;
  const raw = pos + vx * t - min + 8;
  let p = raw % (2 * (fieldW + 16 - 2 * w));
  const range = fieldW + 16 - 2 * w;
  if (p < 0) p += 2 * range;
  // Simpler reflection between 8+w/2 and fieldW-8-w/2
  const lo = 8 + w / 2;
  const hi = fieldW - 8 - w / 2;
  const r = hi - lo;
  if (r <= 0) return fieldW / 2;
  let q = (pos + vx * t - lo) % (2 * r);
  if (q < 0) q += 2 * r;
  return lo + (q > r ? 2 * r - q : q);
}

function orbPosAt(orb, tau, fieldW) {
  const lo = 14;
  const hi = fieldW - 14;
  const range = hi - lo;
  const span = 2 * range;
  let q = (orb.x + orb.vx * tau - lo) % span;
  if (q < 0) q += span;
  const x = lo + (q > range ? span - q : q);
  return { x, y: orb.y + orb.vy * tau };
}

function wallGapAt(w, gi, tau, fieldW) {
  const g = w.gaps[gi];
  let centre = g.centre;
  let width = g.width;
  if (w.kind === 'MG' && w.moveVx !== 0 && w.moveMax > w.moveMin) {
    const r = w.moveMax - w.moveMin;
    let q = (g.centre - w.moveMin + w.moveVx * w.moveDir * tau) % (2 * r);
    if (q < 0) q += 2 * r;
    centre = w.moveMin + (q > r ? 2 * r - q : q);
  } else if (w.kind === 'DR') {
    const r = 500;
    let q = (g.centre - 250 + w.driftVx * w.moveDir * tau) % (2 * r);
    if (q < 0) q += 2 * r;
    centre = 250 + (q > r ? 2 * r - q : q);
  } else if (w.kind === 'ST') {
    const trigLeft = w.triggered ? 0 : Math.max(0, (150 - w.y) / w.vy);
    const elapsed = w.triggered ? w.triggerT + tau : tau - trigLeft;
    const p = Math.min(1, Math.max(0, elapsed / w.triggerDur));
    width = w.shrinkFrom + (w.shrinkTo - w.shrinkFrom) * p;
  } else if (w.kind === 'CG' && gi === w.closeIndex) {
    const trigLeft = w.triggered ? 0 : Math.max(0, (150 - w.y) / w.vy);
    const elapsed = w.triggered ? w.triggerT + tau : tau - trigLeft;
    const p = Math.min(1, Math.max(0, elapsed / w.triggerDur));
    width = w.closeFrom * (1 - p);
  } else if (w.kind === 'MF') {
    const from = w.flipFrom[gi] ?? g.centre;
    let p = 0;
    if (w.flipped && !w.flipping) p = 1;
    else if (w.flipping) p = Math.min(1, Math.max(0, (w.flipT + tau) / w.flipDur));
    else {
      const triggerLeft = Math.max(0, (MECH.mirror.flipY - w.y) / w.vy);
      if (tau >= triggerLeft) p = Math.min(1, (tau - triggerLeft) / w.flipDur);
    }
    const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    centre = from + (fieldW - 2 * from) * eased;
  }
  return { centre, width };
}

function bouncerYAt(b, tau) {
  let y = b.y;
  let state = b.state;
  let timer = b.timer;
  let left = tau;
  const v1 = b.v * MECH.bouncer.firstScale;
  const v2 = b.v * MECH.bouncer.secondScale;
  const riseSpeed = (MECH.bouncer.bottom - MECH.bouncer.top) / MECH.bouncer.riseTime;
  for (let i = 0; i < 12 && left > 0; i++) {
    if (state === 'fall1') {
      const toBottom = Math.max(0, (MECH.bouncer.bottom - y) / v1);
      if (left <= toBottom) { y += v1 * left; left = 0; }
      else { y = MECH.bouncer.bottom; left -= toBottom; state = 'pause1'; timer = MECH.bouncer.pause1; }
    } else if (state === 'pause1') {
      if (left <= timer) { timer -= left; left = 0; }
      else { left -= timer; state = 'rise'; }
    } else if (state === 'rise') {
      const toTop = Math.max(0, (y - MECH.bouncer.top) / riseSpeed);
      if (left <= toTop) { y -= riseSpeed * left; left = 0; }
      else { y = MECH.bouncer.top; left -= toTop; state = 'pause2'; timer = MECH.bouncer.pause2; }
    } else if (state === 'pause2') {
      if (left <= timer) { timer -= left; left = 0; }
      else { left -= timer; state = 'fall2'; }
    } else {
      y += v2 * left; left = 0;
    }
  }
  return y;
}

function fanAngleAt(f, tau) {
  if (f.state === 'warn') {
    const rem = f.warnDur - f.t;
    if (tau < rem) return null;
    const t = tau - rem;
    if (t > f.activeDur) return null;
    return MECH.fan.speed * t;
  }
  const t = f.t + tau;
  if (t > f.activeDur) return null;
  return f.angle + MECH.fan.speed * tau;
}

function distPointSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const k = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + dx * k), py - (ay + dy * k));
}

function fanHitAt(f, x, py, tau) {
  const angle = fanAngleAt(f, tau);
  if (angle === null) return false;
  const armHit = MECH.fan.armW / 2 - INSET + HIT_R;
  for (let i = 0; i < 3; i++) {
    const a = angle + (i * Math.PI * 2) / 3;
    const bx = f.x + Math.cos(a) * MECH.fan.armLen;
    const by = MECH.fan.y + Math.sin(a) * MECH.fan.armLen;
    if (distPointSeg(x, py, f.x, MECH.fan.y, bx, by) <= armHit) return true;
  }
  return false;
}

function hitAt(engine, x, tau, now, seen, reaction) {
  const py = engine.player.y;
  const fieldW = engine.world.width;
  const reachY = HIT_R + INSET;
  const zones = engine.campaign ? engine.mechs.zones.filter((z) => z.state === 'active') : [];
  for (const o of engine.obstacles) {
    if (!visible(seen, 'o:' + o.id, now, reaction)) continue;
    let vy = o.vy;
    if (o.free && zones.length) for (const z of zones) if (Math.abs(o.x - z.x) <= z.width / 2) vy *= MECH.zone.factor;
    const oy = o.y + vy * tau;
    if (Math.abs(oy - py) > o.h / 2 + reachY) continue;
    const ox = o.vx !== 0 ? bouncePos(o.x, o.vx, tau, o.w, fieldW) : o.x;
    if (Math.abs(x - ox) <= o.w / 2 + reachY) return true;
  }
  for (const w of engine.mechs.walls) {
    if (!visible(seen, 'w:' + w.id, now, reaction)) continue;
    const wy = w.y + w.vy * tau;
    if (wy > py + w.h / 2 + reachY + 20) continue;
    if (Math.abs(wy - py) > w.h / 2 + reachY) continue;
    let safe = false;
    for (let gi = 0; gi < w.gaps.length; gi++) {
      const g = wallGapAt(w, gi, tau, fieldW);
      if (Math.abs(x - g.centre) <= Math.max(0, g.width / 2 - reachY - 0.2)) { safe = true; break; }
    }
    if (!safe) return true;
  }
  for (const l of engine.mechs.lasers) {
    if (!visible(seen, 'l:' + l.id, now, reaction)) continue;
    let elapsed;
    if (l.state === 'warn') {
      const warnLeft = Math.max(0, l.warnDur - l.t);
      if (tau < warnLeft) continue;
      elapsed = tau - warnLeft;
    } else {
      elapsed = l.t + tau;
    }
    if (elapsed < 0 || elapsed > l.sweepDur) continue;
    const from = l.side === 'left' ? -MECH.laser.width / 2 : fieldW + MECH.laser.width / 2;
    const dir = l.side === 'left' ? 1 : -1;
    const bx = from + dir * MECH.laser.speed * elapsed;
    if (Math.abs(x - bx) <= MECH.laser.width / 2 - INSET + HIT_R) return true;
  }
  for (const f of engine.mechs.fans) {
    if (!visible(seen, 'f:' + f.id, now, reaction)) continue;
    let activeStart;
    let activeEnd;
    if (f.state === 'warn') {
      activeStart = Math.max(0, f.warnDur - f.t);
      activeEnd = activeStart + f.activeDur;
    } else {
      activeStart = 0;
      activeEnd = Math.max(0, f.activeDur - f.t);
    }
    if (tau < activeStart || tau > activeEnd) continue;
    if (Math.abs(x - f.x) <= MECH.fan.safe + 4) return true;
  }
  for (const b of engine.mechs.bouncers) {
    if (!visible(seen, 'b:' + b.id, now, reaction)) continue;
    const by = bouncerYAt(b, tau);
    if (Math.abs(x - b.x) > b.w / 2 + reachY) continue;
    if (Math.abs(by - py) <= b.h / 2 + reachY) return true;
  }
  for (const s of engine.mechs.splitters) {
    if (!visible(seen, 's:' + s.id, now, reaction)) continue;
    if (s.y > py + 150) continue;
    let y = s.y;
    let splitT = s.splitT;
    let splitting = s.splitting;
    let left = tau;
    if (!splitting) {
      const toSplit = Math.max(0, (MECH.splitter.splitY - s.y) / (s.v * MECH.splitter.firstScale));
      const fall = Math.min(left, toSplit);
      y += s.v * MECH.splitter.firstScale * fall;
      left -= fall;
      if (left <= 0) {
        if (Math.abs(x - s.x) <= s.w / 2 + reachY && Math.abs(y - py) <= s.h / 2 + reachY) return true;
        continue;
      }
      splitting = true;
      splitT = 0;
      const tSplit = Math.min(left, MECH.splitter.splitTime);
      splitT = tSplit / MECH.splitter.splitTime;
      left -= tSplit;
      y += s.v * MECH.splitter.firstScale * tSplit;
      if (left > 0) y += s.v * MECH.splitter.childScale * left;
    } else {
      const tSplit = Math.min(left, Math.max(0, (1 - s.splitT) * MECH.splitter.splitTime));
      splitT = Math.min(1, s.splitT + tSplit / MECH.splitter.splitTime);
      left -= tSplit;
      y += s.v * MECH.splitter.firstScale * tSplit;
      if (left > 0) y += s.v * MECH.splitter.childScale * left;
    }
    if (Math.abs(y - py) > s.h / 2 + reachY) continue;
    if (splitT >= 0.99) {
      if (Math.abs(x - (s.x - MECH.splitter.childOffset)) <= MECH.splitter.childW / 2 + reachY) return true;
      if (Math.abs(x - (s.x + MECH.splitter.childOffset)) <= MECH.splitter.childW / 2 + reachY) return true;
    } else if (Math.abs(x - s.x) <= s.w / 2 + reachY) return true;
  }
  for (const h of engine.mechs.homings) {
    if (!visible(seen, 'h:' + h.id, now, reaction)) continue;
    const hy = Math.min(h.y + h.v * h.speedScale * tau, 1200);
    if (Math.abs(hy - py) > h.h / 2 + reachY) continue;
    const steer = h.locked ? 0 : Math.min(h.maxLateral, MECH.homing.steer * tau);
    const hx = h.x + Math.sign(engine.player.x - h.x) * steer;
    if (Math.abs(x - hx) <= h.w / 2 + reachY) return true;
  }
  for (const orb of engine.boss5Orbs || []) {
    if (!visible(seen, 'or:' + orb.id, now, reaction)) continue;
    const p = orbPosAt(orb, tau, fieldW);
    const ox = p.x;
    const oy = p.y;
    const reach = HIT_R + orb.radius - INSET + 0.5;
    if ((x - ox) * (x - ox) + (py - oy) * (py - oy) <= reach * reach) return true;
  }
  return false;
}

class Bot {
  constructor(maxSpeed, reaction) {
    this.maxSpeed = maxSpeed;
    this.reaction = reaction;
    this.seen = new Map();
    this.target = null;
    this.lastPlanAt = -99;
    this.lastIds = new Set();
    this.lastNow = -1;
    this.targetHitT = 99;
    this.targetDelay = 0;
    this.moveAt = 0;
  }

  hazardIds(engine) {
    const ids = [];
    for (const o of engine.obstacles) ids.push('o' + o.id);
    for (const w of engine.mechs.walls) ids.push('w' + w.id);
    for (const l of engine.mechs.lasers) ids.push('l' + l.id);
    for (const f of engine.mechs.fans) ids.push('f' + f.id);
    for (const b of engine.mechs.bouncers) ids.push('b' + b.id);
    for (const s of engine.mechs.splitters) ids.push('s' + s.id);
    for (const h of engine.mechs.homings) ids.push('h' + h.id);
    for (const orb of engine.boss5Orbs || []) ids.push('or' + orb.id);
    return ids;
  }

  choose(engine, now, dt) {
    const ids = this.hazardIds(engine);
    let fresh = false;
    for (const id of ids) {
      if (!this.lastIds.has(id)) { fresh = true; break; }
    }
    this.lastIds = new Set(ids);
    const cur = engine.player.x;
    const due = now - this.lastPlanAt > (this.reaction > 0 ? 0.045 : 0.14);
    const remaining = this.targetHitT - (now - this.lastPlanAt);
    const urgent = remaining < 0.42 && now - this.lastPlanAt > 0.018;
    const waiting = this.moveAt > now;
    const needReplan = this.target === null || (this.reaction === 0 && fresh) || (!waiting && (due || urgent));
    if (needReplan) {
      this.target = this.plan(engine, now);
      this.moveAt = now + this.targetDelay;
      this.lastPlanAt = now;
    }
    return this.target ?? cur;
  }

  plan(engine, now) {
    const fieldW = engine.world.width;
    const minX = MIN_X;
    const maxX = fieldW - MIN_X;
    const cur = engine.player.x;
    const maxSpeed = this.maxSpeed;
    const candidates = new Set();
    for (let x = minX; x <= maxX; x += 24) candidates.add(x);
    candidates.add(maxX);
    for (const frac of [0.08, 0.5, 0.92, 0.14, 0.86]) candidates.add(fieldW * frac);
    candidates.add(cur);
    candidates.add(this.target ?? cur);
    const snap = this.collectHazards(engine, now);
    const hazards = [];
    const wrap = (key, item) => {
      const o = { obstacles: [], walls: [], lasers: [], fans: [], bouncers: [], splitters: [], homings: [], bossOrbs: [], zones: snap.zones };
      o[key] = [item];
      hazards.push(o);
    };
    for (const h of snap.obstacles) wrap('obstacles', h);
    for (const h of snap.walls) wrap('walls', h);
    for (const h of snap.lasers) wrap('lasers', h);
    for (const h of snap.fans) wrap('fans', h);
    for (const h of snap.bouncers) wrap('bouncers', h);
    for (const h of snap.splitters) wrap('splitters', h);
    for (const h of snap.homings) wrap('homings', h);
    for (const h of snap.bossOrbs) wrap('bossOrbs', h);
    const addCand = (x) => {
      if (Number.isFinite(x) && x >= minX && x <= maxX) candidates.add(x);
    };
    for (const o of snap.obstacles) {
      const half = o.w / 2 - INSET + HIT_R + 0.5;
      addCand(o.x - half);
      addCand(o.x + half);
    }
    for (const orb of snap.bossOrbs) {
      const reach = HIT_R + orb.radius - INSET + 0.5;
      const p = orbPosAt(orb, 1.0, fieldW);
      addCand(p.x - reach);
      addCand(p.x + reach);
    }
    for (const w of snap.walls) {
      for (const g of w.gaps) {
        const half = Math.max(0, g.width / 2 - (HIT_R - INSET) - 0.5);
        addCand(g.centre);
        addCand(g.centre - half);
        addCand(g.centre + half);
        if (w.kind === 'MF') {
          const fin = fieldW - g.centre;
          addCand(fin);
          addCand(fin - half);
          addCand(fin + half);
        }
      }
    }
    let bestX = cur;
    let bestScore = -Infinity;
    let bestHitT = 99;
    let bestDelay = 0;
    const step = 0.0125;
    const horizon = 1.05;
    for (const x of candidates) {
      const dist = Math.abs(x - cur);
      const travel = dist / maxSpeed;
      const sign = Math.sign(x - cur);
      let hitT = -Infinity;
      let pathDelay = 0;
      const delays = dist > 0.1 ? [0, 0.18, 0.24, 0.12, 0.30, 0.36] : [0];
      for (const delay of delays) {
        const endT = Math.max(0.8, Math.min(horizon, delay + travel + 0.5));
        let pathHit = Infinity;
        for (let tau = 0; tau <= endT + 1e-9; tau += step) {
          const pos = tau <= delay || sign === 0 ? cur : cur + sign * maxSpeed * Math.min(tau - delay, travel);
          let hit = false;
          for (const hz of hazards) {
            if (hitAtSnap(engine, hz, pos, tau, fieldW)) { hit = true; break; }
          }
          if (hit) { pathHit = tau; break; }
        }
        if (pathHit > hitT) { hitT = pathHit; pathDelay = delay; }
        if (hitT === Infinity) break;
        if (delay === 0 && pathHit === Infinity) break;
      }
      let score;
      if (hitT === Infinity) {
        score = 1_000_000 - dist - (x === cur ? 0.1 : 0);
      } else {
        score = hitT * 10_000 - dist * 0.5;
        if (hitT <= 0.02) score -= 100_000;
      }
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestHitT = Math.min(hitT, 99);
        bestDelay = pathDelay;
      }
    }
    this.targetHitT = bestHitT;
    this.targetDelay = bestDelay;
    return bestX;
  }

  collectHazards(engine, now) {
    // Snapshot only hazards the bot can currently see.
    const snap = {
      obstacles: engine.obstacles.map((o) => ({ ...o })),
      walls: engine.mechs.walls.map((w) => ({ ...w, gaps: w.gaps.map((g) => ({ ...g })) })),
      lasers: engine.mechs.lasers.map((l) => ({ ...l })),
      fans: engine.mechs.fans.map((f) => ({ ...f })),
      bouncers: engine.mechs.bouncers.map((b) => ({ ...b })),
      splitters: engine.mechs.splitters.map((s) => ({ ...s })),
      homings: engine.mechs.homings.map((h) => ({ ...h })),
      bossOrbs: (engine.boss5Orbs || []).map((o) => ({ ...o })),
    };
    const filterSeen = (arr, prefix) => arr.filter((h) => visible(this.seen, prefix + h.id, now, this.reaction));
    return {
      obstacles: filterSeen(snap.obstacles, 'o:'),
      walls: filterSeen(snap.walls, 'w:'),
      lasers: filterSeen(snap.lasers, 'l:'),
      fans: filterSeen(snap.fans, 'f:'),
      bouncers: filterSeen(snap.bouncers, 'b:'),
      splitters: filterSeen(snap.splitters, 's:'),
      homings: filterSeen(snap.homings, 'h:'),
      bossOrbs: filterSeen(snap.bossOrbs, 'or:'),
      zones: engine.campaign ? engine.mechs.zones.filter((z) => z.state === 'active').map((z) => ({ ...z })) : [],
    };
  }

  control(engine, target, dt) {
    if (engine.time < this.moveAt) return engine.player.x;
    const minX = MIN_X;
    const maxX = engine.world.width - minX;
    const cur = engine.player.x;
    const step = this.maxSpeed * dt;
    const delta = Math.max(-step, Math.min(step, target - cur));
    const factor = 1 - Math.exp(-PLAYER.dragFollow * dt);
    const next = Math.max(minX, Math.min(maxX, cur + delta / Math.max(0.0001, factor)));
    return { axis: 0, dragTargetX: next, snap: false };
  }
}

function hitAtSnap(engine, hz, x, tau, fieldW) {
  // Same geometry as hitAt, but against the pre-filtered visible snapshot.
  const py = engine.player.y;
  const reachY = HIT_R - INSET;
  for (const o of hz.obstacles) {
    let vy = o.vy;
    if (o.free && hz.zones.length) for (const z of hz.zones) if (Math.abs(o.x - z.x) <= z.width / 2) vy *= MECH.zone.factor;
    const oy = o.y + vy * tau;
    if (Math.abs(oy - py) > o.h / 2 + reachY) continue;
    const ox = o.vx !== 0 ? (o.bounce === false ? o.x + o.vx * tau : bouncePos(o.x, o.vx, tau, o.w, fieldW)) : o.x;
    if (Math.abs(x - ox) <= o.w / 2 + reachY) return true;
  }
  for (const w of hz.walls) {
    const wy = w.y + w.vy * tau;
    if (wy > py + w.h / 2 + reachY + 20) continue;
    if (Math.abs(wy - py) > w.h / 2 + reachY) continue;
    let safe = false;
    for (let gi = 0; gi < w.gaps.length; gi++) {
      const g = wallGapAt(w, gi, tau, fieldW);
      if (Math.abs(x - g.centre) <= Math.max(0, g.width / 2 - reachY - 0.2)) { safe = true; break; }
    }
    if (!safe) return true;
  }
  for (const l of hz.lasers) {
    let elapsed;
    if (l.state === 'warn') {
      const warnLeft = Math.max(0, l.warnDur - l.t);
      if (tau < warnLeft) continue;
      elapsed = tau - warnLeft;
    } else elapsed = l.t + tau;
    if (elapsed < 0 || elapsed > l.sweepDur) continue;
    const from = l.side === 'left' ? -MECH.laser.width / 2 : fieldW + MECH.laser.width / 2;
    const dir = l.side === 'left' ? 1 : -1;
    const bx = from + dir * MECH.laser.speed * elapsed;
    if (Math.abs(x - bx) <= MECH.laser.width / 2 - INSET + HIT_R) return true;
  }
  for (const f of hz.fans) {
    if (fanHitAt(f, x, py, tau)) return true;
  }
  for (const b of hz.bouncers) {
    const by = bouncerYAt(b, tau);
    if (Math.abs(x - b.x) > b.w / 2 + reachY) continue;
    if (Math.abs(by - py) <= b.h / 2 + reachY) return true;
  }
  for (const s of hz.splitters) {
    if (s.y > py + 150) continue;
    let y = s.y;
    let splitT = s.splitting ? s.splitT : 0;
    let splitting = s.splitting;
    let left = tau;
    if (!splitting) {
      const tToSplit = Math.max(0, (MECH.splitter.splitY - y) / (s.v * MECH.splitter.firstScale));
      if (left <= tToSplit) {
        y += s.v * MECH.splitter.firstScale * left;
        left = 0;
      } else {
        y = MECH.splitter.splitY;
        left -= tToSplit;
        splitting = true;
        splitT = 0.0001;
      }
    }
    if (splitting && left > 0) {
      const tFirst = Math.max(0, (1 - splitT) * MECH.splitter.splitTime);
      const useFirst = Math.min(left, tFirst);
      y += s.v * MECH.splitter.firstScale * useFirst;
      splitT = Math.min(1, splitT + useFirst / MECH.splitter.splitTime);
      left -= useFirst;
      if (left > 0) y += s.v * MECH.splitter.childScale * left;
    }
    if (Math.abs(y - py) > s.h / 2 + reachY) continue;
    const eased = 1 - Math.pow(1 - Math.max(0, splitT), 2);
    const offset = MECH.splitter.childOffset * eased;
    const w = MECH.splitter.w + (MECH.splitter.childW - MECH.splitter.w) * eased;
    if (Math.abs(x - (s.x - offset)) <= w / 2 + reachY) return true;
    if (Math.abs(x - (s.x + offset)) <= w / 2 + reachY) return true;
  }
  for (const h of hz.homings) {
    let hy;
    let hx = h.x;
    if (h.locked) {
      hy = h.y + h.v * MECH.homing.lockScale * tau;
    } else {
      const tLock = Math.max(0, (MECH.homing.lockY - h.y) / (h.v * h.speedScale));
      if (tau <= tLock) hy = h.y + h.v * h.speedScale * tau;
      else hy = MECH.homing.lockY + h.v * MECH.homing.lockScale * (tau - tLock);
      const dx = engine.player.x - h.x;
      const step = Math.min(Math.abs(dx), h.maxLateral * Math.min(tau, tLock));
      hx = h.x + Math.sign(dx) * step;
    }
    if (Math.abs(hy - py) > h.h / 2 + reachY) continue;
    if (Math.abs(x - hx) <= h.w / 2 + reachY) return true;
  }
  for (const orb of hz.bossOrbs || []) {
    const p = orbPosAt(orb, tau, fieldW);
    const reach = HIT_R + orb.radius - INSET + 0.5;
    if ((x - p.x) * (x - p.x) + (py - p.y) * (py - p.y) <= reach * reach) return true;
  }
  return false;
}

function makeRun(levelDef, width = 1000) {
  const engine = new GameEngine();
  engine.reset({ width, height: 1000, bottomOffset: 150 }, levelDef);
  engine.mercyTime = 0;
  engine.freezeTime = 0;
  return engine;
}

function prepNoBoons(engine) {
  engine.shieldTime = 0;
  engine.shieldCharges = 0;
  engine.graceTime = 0;
  engine.mercyTime = 0;
  engine.freezeTime = 0;
  engine.powers.slow = engine.powers.ghost = engine.powers.magnet = engine.powers.double = 0;
  engine.pickups.length = 0;
  engine.powerTokens.length = 0;
}

function runCampaign(levelId, seed, topSpeed, reaction) {
  const originalRandom = Math.random;
  Math.random = mulberry32(seed);
  const engine = makeRun(getLevel(levelId));
  const bot = new Bot(topSpeed, reaction);
  const dt = 1 / 60;
  let hit = null;
  let death = null;
  while (engine.time < BOT_BARS.runCapSeconds && engine.mode === 'running') {
    prepNoBoons(engine);
    // BOSS 04 ECHO CORE: the fixed schedule tells the bot the exact next gap centre.
    const boss4 = engine.campaign?.boss4 ? boss4Schedule('phone', 1000, 1000) : null;
    let target;
    if (boss4) {
      const nextWave = Math.min(44, engine.boss4Info.wavesCleared);
      target = boss4.gates[nextWave].centre;
    } else {
      target = bot.choose(engine, engine.time, dt);
    }
    engine.update(dt, bot.control(engine, target, dt));
    if (engine.mode === 'dying') {
      hit = engine.time;
      death = {
        px: engine.player.x,
        obstacles: engine.obstacles.filter((o) => Math.abs(o.y - engine.player.y) < 200).map((o) => ({ x: +o.x.toFixed(1), y: +o.y.toFixed(1), w: o.w, h: o.h, vx: o.vx })),
        walls: engine.mechs.walls.filter((w) => Math.abs(w.y - engine.player.y) < 300).map((w) => ({ kind: w.kind, y: +w.y.toFixed(1), gaps: w.gaps })),
        lasers: engine.mechs.lasers.map((l) => ({ side: l.side, state: l.state, t: +l.t.toFixed(2), x: +l.x.toFixed(1) })),
        fans: engine.mechs.fans.map((f) => ({ x: +f.x.toFixed(1), state: f.state, t: +f.t.toFixed(2) })),
        bouncers: engine.mechs.bouncers.filter((b) => Math.abs(b.y - engine.player.y) < 300).map((b) => ({ x: +b.x.toFixed(1), y: +b.y.toFixed(1), state: b.state, w: b.w, h: b.h })),
        splitters: engine.mechs.splitters.filter((s) => Math.abs(s.y - engine.player.y) < 300).map((s) => ({ x: +s.x.toFixed(1), y: +s.y.toFixed(1), splitT: s.splitT, splitting: s.splitting })),
        homings: engine.mechs.homings.filter((h) => Math.abs(h.y - engine.player.y) < 300).map((h) => ({ x: +h.x.toFixed(1), y: +h.y.toFixed(1), w: h.w, h: h.h, locked: h.locked })),
        zones: engine.mechs.zones.map((z) => ({ x: +z.x.toFixed(1), state: z.state })),
      };
      break;
    }
  }
  const out = {
    level: levelId, seed, mode: engine.mode, time: +engine.time.toFixed(2), score: Math.floor(engine.score),
    gold: engine.campaign?.gold, hit: hit === null ? null : +hit.toFixed(2), death, log: engine.spawnLog.slice(),
    bossPips: engine.boss5Active ? engine.boss5Pips : undefined,
    bossLog: engine.boss5Active ? engine.boss5Log.slice() : undefined,
    pips: engine.boss4Pips,
  };
  Math.random = originalRandom;
  return out;
}

function runInfinite(seed, topSpeed, reaction, untilTime) {
  const originalRandom = Math.random;
  Math.random = mulberry32(seed);
  const engine = makeRun(null, 1000);
  const spawnTimes = [];
  const origNext = engine.spawner.next.bind(engine.spawner);
  engine.spawner.next = (world) => {
    spawnTimes.push(engine.time);
    return origNext(world);
  };
  const bot = new Bot(topSpeed, reaction);
  const dt = 1 / 60;
  let hit = null;
  let death = null;
  while (engine.time < untilTime && engine.mode === 'running') {
    prepNoBoons(engine);
    const target = bot.choose(engine, engine.time, dt);
    engine.update(dt, bot.control(engine, target, dt));
    if (engine.mode === 'dying') {
      hit = engine.time;
      death = { px: engine.player.x, obstacles: engine.obstacles.filter((o) => Math.abs(o.y - engine.player.y) < 200).map((o) => ({ kind: o.kind, x: o.x, y: o.y, w: o.w, h: o.h, vx: o.vx })), walls: engine.mechs.walls.map((w) => ({ kind: w.kind, y: w.y, gaps: w.gaps })), lasers: engine.mechs.lasers.map((l) => ({ side: l.side, state: l.state, t: l.t, x: l.x })) };
      break;
    }
  }
  const out = {
    seed, mode: engine.mode, time: +engine.time.toFixed(2), hit: hit === null ? null : +hit.toFixed(2),
    wallSpeed: mod.speedFor(engine.time), speedAt1590: mod.speedFor(1590),
    spawnsBefore30: engine.spawnLog.filter((e) => e.time < 30).length,
    spawnTimes, death, log: engine.spawnLog.slice(),
  };
  Math.random = originalRandom;
  return out;
}

/* -------------------------------------------------------------------------- */
/* Checks                                                                     */
/* -------------------------------------------------------------------------- */

const FREE_WINDOW = 0.8 + 1e-6;

function blockedLanesOf(e) {
  if (e.type === 'SOLO' || e.type === 'PAIR') return e.lanes || [];
  if (e.type === 'WALL' || e.type === 'EXTRA') {
    if (e.lanes) return e.lanes;
    return [0, 1, 2].filter((lane) => lane !== (e.freeLane ?? 1));
  }
  return [];
}

/** Validate the lane rules from the spawn log: same-lane spacing >= 1.2 s, one
 *  lane clear for +/-0.8 s around every spawn, and a clear lane on the far side
 *  of every laser sweep for +/-0.8 s. */
function validateFreeSpan(log) {
  const events = (log || []).filter((e) => ['SOLO', 'PAIR', 'LASER', 'WALL', 'EXTRA'].includes(e.type));
  for (let lane = 0; lane < 3; lane++) {
    const arr = events.filter((e) => e.type !== 'LASER' && blockedLanesOf(e).includes(lane));
    for (let i = 1; i < arr.length; i++) {
      if (arr[i].time - arr[i - 1].time < 1.2 - 1e-6) {
        return `same-lane gap ${(arr[i].time - arr[i - 1].time).toFixed(2)}s lane ${lane} at ${arr[i].time.toFixed(2)}s`;
      }
    }
  }
  for (const e of events) {
    if (e.type === 'LASER') {
      const lane = e.safeLane;
      const blocked = events.some(
        (x) => x !== e && x.type !== 'LASER' && Math.abs(x.time - e.time) <= FREE_WINDOW && blockedLanesOf(x).includes(lane),
      );
      if (blocked) return `laser safe lane ${lane} not clear at ${e.time.toFixed(2)}s`;
    } else {
      const own = blockedLanesOf(e);
      const free = e.type === 'PAIR' ? [e.freeLane] : e.type === 'SOLO' ? e.freeLanes || [0, 1, 2].filter((l) => !own.includes(l)) : [e.freeLane];
      const clear = free.some(
        (lane) =>
          lane !== undefined &&
          !events.some(
            (x) => x !== e && x.type !== 'LASER' && Math.abs(x.time - e.time) <= FREE_WINDOW && blockedLanesOf(x).includes(lane),
          ),
      );
      if (!clear) return `no lane clear +/-0.8s at ${e.time.toFixed(2)}s (${e.type})`;
    }
  }
  return null;
}

function validateLateMix(level, log) {
  if (level >= 71) {
    const def = getLevel(level);
    const data = def.patternData;
    if (!data || !data.cycle || data.cycle.length === 0) return `L${level} missing pattern data`;
    if (data.fairGap < FAIR_GAP_FLOOR_PX) return `L${level} fair gap ${data.fairGap} < ${FAIR_GAP_FLOOR_PX}`;
    if (def.fairGap !== undefined && def.fairGap < FAIR_GAP_FLOOR_PX) return `L${level} level fair gap ${def.fairGap} < ${FAIR_GAP_FLOOR_PX}`;
    if (def.speed > LEVEL_SPEED_CAP) return `L${level} speed ${def.speed} > ${LEVEL_SPEED_CAP}`;
    if (!def.mix || def.mix.per !== data.cycle.length) return `L${level} mix does not match cycle length`;
    const counts = { S: 0, P: 0, L: 0 };
    for (const step of data.cycle) counts[step]++;
    if (counts.S !== def.mix.solo || counts.P !== def.mix.pair || counts.L !== def.mix.laser) {
      return `L${level} mix counts ${def.mix.solo}/${def.mix.pair}/${def.mix.laser} do not match cycle`;
    }
    const events = (log || []).filter((e) => ['SOLO', 'PAIR', 'LASER'].includes(e.type));
    for (let i = 0; i < events.length; i++) {
      const expected = data.cycle[i % data.cycle.length];
      const got = events[i].type === 'SOLO' ? 'S' : events[i].type === 'PAIR' ? 'P' : 'L';
      if (got !== expected) return `L${level} cycle order at spawn ${i + 1}: expected ${expected}, got ${got}`;
    }
    return null;
  }
  if (level < 61 || level > 70) return null;
  const events = (log || []).filter((e) => ['SOLO', 'PAIR', 'LASER'].includes(e.type));
  if (level === 61 && events.some((e) => e.type === 'LASER' && e.time < 6)) return 'L61 laser before 6 s';
  if (level === 70) {
    const extra = (log || []).filter((e) => e.kind === 'EXTRA');
    if (extra.length !== 1 || extra[0].time < 44.9 || extra[0].time > 45.1) return 'L70 extra wall missing at 45 s';
    const n = events.length;
    const c = { SOLO: 0, PAIR: 0, LASER: 0 };
    for (const e of events) c[e.type]++;
    if (n >= 25 && (Math.abs(c.SOLO / n - 0.48) > 0.025 || Math.abs(c.PAIR / n - 0.12) > 0.02 || Math.abs(c.LASER / n - 0.4) > 0.025)) {
      return `L70 mix ${c.SOLO}/${c.PAIR}/${c.LASER} over ${n}`;
    }
    for (let start = 0; start + 25 <= events.length; start += 25) {
      const chunk = events.slice(start, start + 25);
      const cc = { SOLO: 0, PAIR: 0, LASER: 0 };
      for (const e of chunk) cc[e.type]++;
      if (cc.SOLO !== 12 || cc.PAIR !== 3 || cc.LASER !== 10) {
        return `L70 mix at spawns ${start + 1}-${start + 25}: ${cc.SOLO}/${cc.PAIR}/${cc.LASER}`;
      }
    }
    return null;
  }
  const expected = {
    61: [7, 1, 2], 62: [6, 2, 2], 63: [7, 0, 3], 64: [6, 1, 3],
    65: [6, 1, 3], 66: [5, 2, 3], 67: [5, 2, 3], 68: [5, 1, 4], 69: [5, 1, 4],
  }[level];
  for (let start = 0; start + 10 <= events.length; start += 10) {
    const chunk = events.slice(start, start + 10);
    const c = { SOLO: 0, PAIR: 0, LASER: 0 };
    for (const e of chunk) c[e.type]++;
    if (c.SOLO !== expected[0] || c.PAIR !== expected[1] || c.LASER !== expected[2]) {
      return `L${level} mix at spawns ${start + 1}-${start + 10}: ${c.SOLO}/${c.PAIR}/${c.LASER}`;
    }
  }
  return null;
}

function validateBoss5(log, r) {
  if (!log || !log.length) return 'L75 missing boss timing log';
  if (r.bossPips !== 48) return `L75 pips ${r.bossPips}, expected 48`;
  const overlap = log.find((e) => e.event === 'invariant-overlap');
  if (overlap) return `L75 wall and orb overlap at ${overlap.t.toFixed(3)}s`;
  const walls = log.filter((e) => e.event === 'wall-spawn');
  const volleys = log.filter((e) => e.event === 'volley-spawn');
  const wallExits = log.filter((e) => e.event === 'wall-exit');
  const orbExits = log.filter((e) => e.event === 'orb-exit');
  if (walls.length !== 24) return `L75 walls ${walls.length}, expected 24`;
  if (volleys.length !== 24) return `L75 volleys ${volleys.length}, expected 24`;
  if (wallExits.length !== 24) return `L75 wall exits ${wallExits.length}, expected 24`;
  const GAPS = [176, 168, 160];
  const SPEEDS = [900, 980, 1060];
  const CYCLE = ['B', 'C', 'B', 'A', 'B', 'C', 'B', 'A'];
  const PHONE = { A: 108, B: 160, C: 212 };
  const perPhase = [0, 0, 0];
  for (const w of walls) {
    const ph = Number(w.phase) - 1;
    if (ph < 0 || ph > 2) return `L75 wall phase ${w.phase}`;
    const idx = perPhase[ph]++;
    if (w.slot !== CYCLE[idx]) return `L75 phase ${w.phase} wall ${idx + 1} slot ${w.slot}, expected ${CYCLE[idx]}`;
    if (Math.abs(Number(w.gap) - GAPS[ph]) > 1) return `L75 wall gap ${w.gap}, expected ${GAPS[ph]}`;
    if (Math.abs(Number(w.phoneCentre) - PHONE[w.slot]) > 1e-6) return `L75 gap centre ${w.phoneCentre}, expected ${PHONE[w.slot]}`;
    if (Number(w.speed) !== SPEEDS[ph]) return `L75 wall speed ${w.speed}, expected ${SPEEDS[ph]}`;
    if (Number(w.speed) > 1068) return `L75 wall speed ${w.speed} > 1068`;
    // A wall may only enter after the previous volley's last orb is gone.
    const lastVolleyExit = log
      .filter((e) => e.event === 'volley-exit' && e.t <= w.t + 1e-6)
      .reduce((m, e) => Math.max(m, e.t), -Infinity);
    if (Number.isFinite(lastVolleyExit) && w.t < lastVolleyExit - 1e-6) {
      return `L75 wall at ${w.t.toFixed(3)}s entered before the last volley exited at ${lastVolleyExit.toFixed(3)}s`;
    }
  }
  for (let p = 0; p < 3; p++) {
    if (perPhase[p] !== 8) return `L75 phase ${p + 1} wall count ${perPhase[p]}`;
  }
  const volPerPhase = [0, 0, 0];
  for (const v of volleys) {
    const ph = Number(v.phase) - 1;
    const idx = volPerPhase[ph]++;
    const side = idx % 2 === 0 ? 'right' : 'left';
    if (v.side !== side) return `L75 phase ${v.phase} volley ${idx + 1} side ${v.side}, expected ${side}`;
    const orbs = [1, 2, 3][ph];
    if (Number(v.orbs) !== orbs) return `L75 volley orbs ${v.orbs}, expected ${orbs}`;
    const down = [600, 640, 680][ph];
    const sideSpeed = [300, 340, 380][ph];
    if (Number(v.down) !== down || Number(v.sideSpeed) !== sideSpeed) return `L75 volley speeds ${v.down}/${v.sideSpeed}`;
    if (Number(v.x) !== 500) return `L75 volley launch x ${v.x}, expected 500`;
    const lastWallExit = wallExits.filter((e) => e.t <= v.t + 1e-6).reduce((m, e) => Math.max(m, e.t), -Infinity);
    if (!Number.isFinite(lastWallExit) || v.t < lastWallExit - 1e-6) {
      return `L75 volley at ${v.t.toFixed(3)}s started before the wall left at ${lastWallExit}`;
    }
    const exits = orbExits.filter((e) => e.volleyId === v.volleyId);
    if (exits.length !== orbs) return `L75 volley ${v.volleyId} exits ${exits.length}, expected ${orbs}`;
    for (const ex of exits) {
      if (Number(ex.y) <= 1014 - 1e-6) return `L75 orb exit y ${ex.y} <= 1014`;
      if (Number(ex.x) < 14 - 1e-6 || Number(ex.x) > 986 + 1e-6) return `L75 orb exit x ${ex.x} outside content`;
    }
    const lastExit = exits.reduce((m, e) => Math.max(m, e.t), -Infinity);
    const nextWall = walls.find((w) => w.t > v.t - 1e-6 && w.wallId && w.t >= v.t - 1e-6);
    if (nextWall && nextWall.t < lastExit - 1e-6) {
      return `L75 wall at ${nextWall.t.toFixed(3)}s entered before volley ${v.volleyId} exited at ${lastExit.toFixed(3)}s`;
    }
  }
  for (let p = 0; p < 3; p++) if (volPerPhase[p] !== 8) return `L75 phase ${p + 1} volley count ${volPerPhase[p]}`;
  const bounces = log.filter((e) => e.event === 'orb-bounce');
  for (const b of bounces) {
    if (b.x !== 14 && b.x !== 986) return `L75 orb bounce x ${b.x} not at 14 or 986`;
  }
  const launches = log.filter((e) => e.event === 'orb-launch');
  for (const l of launches) {
    if (Number(l.x) !== 500 || Number(l.y) !== -14) return `L75 orb launch at ${l.x},${l.y}`;
  }
  const pips = log.filter((e) => e.event === 'pip');
  if (pips.length !== 48) return `L75 pip events ${pips.length}, expected 48`;
  for (let i = 0; i < pips.length; i++) {
    if (Number(pips[i].pips) !== i + 1) return `L75 pip out of order at ${i}: ${pips[i].pips}`;
    const expectedKind = i % 2 === 0 ? 'wall' : 'volley';
    if (pips[i].kind !== expectedKind) return `L75 beat ${i + 1} kind ${pips[i].kind}`;
  }
  const clear = log.find((e) => e.event === 'boss-clear');
  if (!clear || Number(clear.pips) !== 48) return 'L75 missing boss-clear 48';
  const pause = log.filter((e) => e.event === 'phase-pause');
  if (pause.length !== 2) return `L75 phase pauses ${pause.length}, expected 2`;
  if (r.mode !== 'won') return `L75 mode ${r.mode}`;
  if (r.time > 110) return `L75 fight time ${r.time}s > 110s`;
  return null;
}

function validateOpening(r) {
  const expectedTimes = mod.infiniteOpeningSpawnTimes();
  if (expectedTimes.length !== 30 || r.spawnsBefore30 !== 30) return `opening spawns ${r.spawnsBefore30}, expected 30`;
  const before = (r.log || []).filter((e) => e.kind === 'OPENING').map((e) => e.time).sort((a, b) => a - b);
  if (before.length !== 30) return `opening clock spawns ${before.length}, expected 30`;
  for (let i = 0; i < 30; i++) {
    if (Math.abs(before[i] - expectedTimes[i]) > 0.035) return `opening spawn ${i + 1} at ${before[i].toFixed(2)}s, expected ${expectedTimes[i]}s`;
  }
  const after = r.spawnTimes.filter((t) => t >= 30 - 1e-6);
  if (after.length === 0) return 'no handover spawn after 30 s';
  if (after[0] < 30 - 1e-6 || after[0] > 30 + 0.85 + 0.001) return `handover spawn at ${after[0].toFixed(2)}s`;
  if (after[0] - before[29] > 0.85 + 0.001) return `handover gap ${(after[0] - before[29]).toFixed(2)}s > 0.85s`;
  for (let i = 1; i < Math.min(after.length, 5); i++) {
    const gap = after[i] - after[i - 1];
    if (gap < 0.05) return `post-handover burst gap ${gap.toFixed(3)}s`;
  }
  return validateFreeSpan(r.log);
}

const LEVELS_TO_CHECK = [
  58, 59, 60,
  ...Array.from({ length: MAX_LEVEL - LATE_LEVEL_START + 1 }, (_, i) => LATE_LEVEL_START + i),
];
const SEEDS_CAMPAIGN = Array.from({ length: 20 }, (_, i) => 6101 + i);
const SEEDS_INFINITE = Array.from({ length: 20 }, (_, i) => 7101 + i);

const failures = [];
const levelResults = {};
for (const L of LEVELS_TO_CHECK) {
  levelResults[L] = { pass: 0, total: SEEDS_CAMPAIGN.length, fails: [] };
  for (const seed of SEEDS_CAMPAIGN) {
    const r = runCampaign(L, seed, 1400, 0);
    const freeFail = L === 75 ? validateBoss5(r.bossLog, r) : validateFreeSpan(r.log) || validateLateMix(L, r.log);
    let why = null;
    if (r.mode !== 'won') why = r.hit !== null ? `hit at ${r.hit}s` : `mode ${r.mode}`;
    else if (r.hit !== null) why = `hit at ${r.hit}s`;
    else if (r.time > BOT_BARS.runCapSeconds) why = `time ${r.time}s > RUN_CAP ${BOT_BARS.runCapSeconds}s`;
    else if (getLevel(L).boss4) {
      if (r.pips !== 45) why = `pips ${r.pips}/45`;
      else if (r.time >= 90) why = `time ${r.time}s >= 90s`;
    }
    else if (r.score < r.gold) why = `score ${r.score} < gold ${r.gold}`;
    else if (getLevel(L).speed > LEVEL_SPEED_CAP) why = `speed ${getLevel(L).speed} > cap ${LEVEL_SPEED_CAP}`;
    else if (freeFail) why = freeFail;
    if (why) {
      levelResults[L].fails.push({ seed, why });
      failures.push(`L${L} seed ${seed}: ${why}`);
    } else {
      levelResults[L].pass++;
    }
  }
  const res = levelResults[L];
  console.log(`L${L}: ${res.fails.length === 0 ? 'PASS' : 'FAIL'} ${res.pass}/${res.total}${res.fails.length ? ' — ' + res.fails.map((f) => `seed ${f.seed}: ${f.why}`).join('; ') : ''}`);
}

let goodPass = 0;
let newPass = 0;
let openingPass = 0;
const goodFails = [];
const newFails = [];
const openingFails = [];
for (const seed of SEEDS_INFINITE) {
  const good = runInfinite(seed, 1400, 0, 1590.5);
  const openingFail = validateOpening(good);
  if (openingFail) {
    openingFails.push({ seed, why: openingFail });
    failures.push(`Infinite seed ${seed} opening: ${openingFail}`);
  } else openingPass++;
  if (good.mode !== 'running' || good.hit !== null || good.time < 1590 - 0.1 || good.speedAt1590 < 1400 || good.wallSpeed < 1400) {
    const why = good.hit !== null ? `hit at ${good.hit}s` : `speed ${good.wallSpeed} at ${good.time}s`;
    goodFails.push({ seed, why });
    failures.push(`Infinite good seed ${seed}: ${why}`);
  } else goodPass++;

  const fresh = runInfinite(seed, 900, 0.4, 40);
  const diedInWindow = fresh.mode === 'dying' && fresh.hit !== null && fresh.hit >= 20 && fresh.hit <= 30;
  if (diedInWindow) newPass++;
  else {
    const why = fresh.mode === 'dying' ? `hit at ${fresh.hit}s` : `survived to ${fresh.time}s`;
    newFails.push({ seed, why });
    failures.push(`Infinite new-player seed ${seed}: ${why}`);
  }
}

console.log(`Infinite good player: ${goodFails.length === 0 ? 'PASS' : 'FAIL'} ${goodPass}/20 (zero hits to 1,590 s, reaches 1,400 u/s)`);
if (goodFails.length) console.log('  fails: ' + goodFails.map((f) => `seed ${f.seed}: ${f.why}`).join('; '));
console.log(`Infinite new player: ${newFails.length === 0 ? 'PASS' : 'FAIL'} ${newPass}/20 (fails 20-30 s, need >=16/20)`);
if (newFails.length) console.log('  fails: ' + newFails.map((f) => `seed ${f.seed}: ${f.why}`).join('; '));
console.log(`Infinite opening: ${openingFails.length === 0 ? 'PASS' : 'FAIL'} ${openingPass}/20 (30 spawns before 30 s, schedule, handover, free-span)`);
if (openingFails.length) console.log('  fails: ' + openingFails.map((f) => `seed ${f.seed}: ${f.why}`).join('; '));

const campaignPass = LEVELS_TO_CHECK.reduce((n, L) => n + levelResults[L].pass, 0);
const campaignTotal = LEVELS_TO_CHECK.length * SEEDS_CAMPAIGN.length;
console.log(`TOTAL campaign ${campaignPass}/${campaignTotal}; Infinite good ${goodPass}/20; Infinite new-player ${newPass}/20 (need >=${BOT_BARS.infiniteNewMinPass}); Infinite opening ${openingPass}/20`);
console.log(`PASS BARS: each campaign level needs ${BOT_BARS.campaignPerLevel}/${BOT_BARS.campaignPerLevel}, run cap ${BOT_BARS.runCapSeconds}s; Infinite new player needs >=${BOT_BARS.infiniteNewMinPass}/20`);
await rm(tempDir, { recursive: true, force: true });
if (failures.length > 0 || newPass < BOT_BARS.infiniteNewMinPass) {
  console.error(`BOT CHECK FAILED (${failures.length} failing checks)`);
  process.exit(1);
}
console.log('BOT CHECK PASSED');
