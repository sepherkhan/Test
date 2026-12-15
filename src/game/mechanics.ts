/**
 * Campaign mechanics (exact numbers from the campaign spec):
 * MG moving gap wall, BN bouncing hazard, LS laser sweep, SP splitting hazard,
 * CG collapsing gap, HM homing mote, BL blackout, GW gravity well, FN rotating fan,
 * MF mirror flip, SZ speed zone. (GT gauntlets are scripted by the engine.)
 *
 * Every timed mechanic starts with a visible warning of at least 0.60 s before it
 * can hit. The system is DOM-free: the engine calls update(), applyFields() and
 * hitTest(); the renderer reads the public arrays.
 */

import { clamp, circleHitsRect, lerp, TAU } from './math';
import type { Obstacle } from './types';

export const MECH = {
  wallH: 44,
  spawnY: -46,
  bouncer: { w: 64, h: 48, bottom: 560, top: 420, pause1: 0.1, riseTime: 0.35, pause2: 0.05, firstScale: 1.0, secondScale: 1.15 },
  // The sweep stops short of the far wall, leaving a 160-unit safe lane ("Safe lane >= 160 from beam").
  laser: { width: 100, speed: 380, crossing: 2.89, warn: 1.0, cooldown: 4.0, safeLane: 160 },
  splitter: { w: 200, h: 44, firstScale: 0.9, splitY: 400, splitTime: 0.45, childW: 70, childOffset: 110, childScale: 1.0, gap: 150 },
  homing: { w: 52, h: 52, firstScale: 0.55, steer: 140, lag: 0.35, lockY: 520, lockScale: 0.8 },
  blackout: { duration: 3.0, warn: 1.0, fade: 0.25, maxPerLevel: 2, minGap: 12, firstAt: 10 },
  well: { y: 420, warn: 1.2, active: 4.0, radius: 250, accel: 240, maxPull: 150 },
  fan: { hubMin: 470, hubMax: 530, y: 600, armW: 40, armLen: 320, speed: Math.PI / 2, active: 3.2, warn: 1.2, safe: 360, clearAfter: 0.8 },
  mirror: { flipY: 300, flipTime: 0.6, reduceFlip: 0.2, preview: 0.75, cooldown: 8.0 },
  zone: { width: 180, warn: 1.5, active: 4.0, factor: 1.35, outside: 500 },
  gauntletTag: 'gauntlet',
} as const;

export type WallKind = 'WG' | 'DG' | 'DR' | 'ST' | 'MG' | 'CG' | 'MF';

export interface WallGap {
  centre: number;
  width: number;
}

export interface WallEntity {
  id: number;
  kind: WallKind;
  /** 'MG', 'CG' or 'MF' for the new mechanics; null for pattern walls. */
  mech: 'MG' | 'CG' | 'MF' | null;
  x: number;
  y: number;
  w: number;
  h: number;
  vy: number;
  gapWidth: number;
  gaps: WallGap[];
  // MG
  moveVx: number;
  moveDir: number;
  moveMin: number;
  moveMax: number;
  // DR
  driftVx: number;
  // ST / CG
  triggered: boolean;
  triggerT: number;
  triggerDur: number;
  closeIndex: number;
  closeFrom: number;
  shrinkIndex: number;
  shrinkFrom: number;
  shrinkTo: number;
  // MF
  age: number;
  flipDelay: number;
  flipDur: number;
  flipT: number;
  flipping: boolean;
  flipped: boolean;
  flipFrom: number[];
  // meta
  gauntlet: boolean;
  nearMissed?: boolean;
}

export interface Bouncer {
  id: number;
  kind: 'BN';
  x: number;
  y: number;
  w: number;
  h: number;
  v: number;
  state: 'fall1' | 'pause1' | 'rise' | 'pause2' | 'fall2';
  timer: number;
  pullVx: number;
  phase: number;
  gauntlet: boolean;
}

export interface Laser {
  id: number;
  kind: 'LS';
  side: 'left' | 'right';
  state: 'warn' | 'sweep';
  t: number;
  warnDur: number;
  sweepDur: number;
  x: number;
  gauntlet: boolean;
}

export interface Splitter {
  id: number;
  kind: 'SP';
  x: number;
  y: number;
  w: number;
  h: number;
  v: number;
  splitT: number;
  splitting: boolean;
  phase: number;
  gauntlet: boolean;
}

export interface Homing {
  id: number;
  kind: 'HM';
  x: number;
  y: number;
  w: number;
  h: number;
  v: number;
  speedScale: number;
  maxLateral: number;
  lockY: number;
  locked: boolean;
  lockedAt: number;
  age: number;
  phase: number;
  gauntlet: boolean;
}

export interface Well {
  id: number;
  kind: 'GW';
  x: number;
  y: number;
  state: 'warn' | 'active';
  t: number;
  warnDur: number;
  activeDur: number;
  gauntlet: boolean;
}

export interface Fan {
  id: number;
  kind: 'FN';
  x: number;
  y: number;
  state: 'warn' | 'active';
  t: number;
  warnDur: number;
  activeDur: number;
  angle: number;
  gauntlet: boolean;
}

export interface SpeedZone {
  id: number;
  kind: 'SZ';
  x: number;
  width: number;
  state: 'warn' | 'active';
  t: number;
  warnDur: number;
  activeDur: number;
  gauntlet: boolean;
}

export interface BlackoutState {
  state: 'off' | 'warn' | 'on';
  warnLeft: number;
  warnDur: number;
  onLeft: number;
  duration: number;
  gauntlet: boolean;
}

export interface MechHit {
  mech: WallKind | 'BN' | 'LS' | 'SP' | 'HM' | 'FN';
  destructible: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  ref: WallEntity | Bouncer | Laser | Splitter | Homing | Fan;
}

export interface MechEnv {
  playerX: number;
  playerY: number;
  obstacles: Obstacle[];
  /** Slow-Mo factor for vertical/lateral hazard movement (1 = normal). */
  slow: number;
  /** Called once when a warning banner should be shown. */
  onBanner?: (text: string) => void;
  /** Reduce Motion: mirror flips become a 0.2 s crossfade. */
  reducedMotion?: boolean;
}

export interface WallSegment {
  x: number;
  w: number;
}

const SEG_EDGE = 0;
const FIELD = 1000;

/** Solid segments of a wall (the gaps are open). */
export function wallSegments(wall: Pick<WallEntity, 'gaps'>, worldW = FIELD): WallSegment[] {
  const gaps = wall.gaps
    .filter((g) => g.width > 0.5)
    .map((g) => ({
      left: clamp(g.centre - g.width / 2, SEG_EDGE, worldW),
      right: clamp(g.centre + g.width / 2, SEG_EDGE, worldW),
    }))
    .sort((a, b) => a.left - b.left);
  const out: WallSegment[] = [];
  let cursor = SEG_EDGE;
  for (const g of gaps) {
    if (g.left > cursor + 0.5) out.push({ x: cursor, w: g.left - cursor });
    cursor = Math.max(cursor, g.right);
  }
  if (worldW > cursor + 0.5) out.push({ x: cursor, w: worldW - cursor });
  return out;
}

/** Solid rectangles of a splitting hazard at its current split progress. */
export function splitterRects(s: Pick<Splitter, 'x' | 'y' | 'h' | 'splitT'>): WallSegment[] {
  const k = clamp(s.splitT, 0, 1);
  const eased = 1 - Math.pow(1 - k, 2);
  const offset = MECH.splitter.childOffset * eased;
  const w = lerp(MECH.splitter.w, MECH.splitter.childW, eased);
  return [
    { x: s.x - offset - w / 2, w },
    { x: s.x + offset - w / 2, w },
  ];
}

function easeInOut(k: number): number {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1) : 0;
  const nx = ax + dx * t;
  const ny = ay + dy * t;
  return Math.hypot(px - nx, py - ny);
}

/** Three fan arm segments for the current angle (hub to tip). */
export function fanArms(fan: Pick<Fan, 'x' | 'y' | 'angle'>): Array<{ ax: number; ay: number; bx: number; by: number; angle: number }> {
  const out: Array<{ ax: number; ay: number; bx: number; by: number; angle: number }> = [];
  for (let i = 0; i < 3; i++) {
    const a = fan.angle + (i * TAU) / 3;
    out.push({
      ax: fan.x,
      ay: fan.y,
      bx: fan.x + Math.cos(a) * MECH.fan.armLen,
      by: fan.y + Math.sin(a) * MECH.fan.armLen,
      angle: a,
    });
  }
  return out;
}

export class MechSystem {
  readonly walls: WallEntity[] = [];
  readonly bouncers: Bouncer[] = [];
  readonly lasers: Laser[] = [];
  readonly splitters: Splitter[] = [];
  readonly homings: Homing[] = [];
  readonly wells: Well[] = [];
  readonly fans: Fan[] = [];
  readonly zones: SpeedZone[] = [];
  blackout: BlackoutState = {
    state: 'off',
    warnLeft: 0,
    warnDur: MECH.blackout.warn,
    onLeft: 0,
    duration: MECH.blackout.duration,
    gauntlet: false,
  };
  /** Time (seconds) until the next laser may start (>= 4 s after the last one ends). */
  laserCooldown = 0;
  /** Time (seconds) until a mirror flip wall may spawn again (8 s cooldown). */
  mirrorCooldown = 0;
  /** Time (seconds) until random spawns may resume after a fan ends. */
  fanClear = 0;
  /** Counts per level for blackout and other caps. */
  blackoutsStarted = 0;
  lastBlackoutEnd = -999;
  /** Playfield width in world units (1000 in campaign, the layout width in Infinite). */
  fieldW = FIELD;
  private nextId = 1;
  private playerHistory: Array<{ t: number; x: number }> = [];
  private clock = 0;

  reset(fieldW = FIELD): void {
    this.fieldW = fieldW;
    this.walls.length = 0;
    this.bouncers.length = 0;
    this.lasers.length = 0;
    this.splitters.length = 0;
    this.homings.length = 0;
    this.wells.length = 0;
    this.fans.length = 0;
    this.zones.length = 0;
    this.blackout = {
      state: 'off',
      warnLeft: 0,
      warnDur: MECH.blackout.warn,
      onLeft: 0,
      duration: MECH.blackout.duration,
      gauntlet: false,
    };
    this.laserCooldown = 0;
    this.mirrorCooldown = 0;
    this.fanClear = 0;
    this.blackoutsStarted = 0;
    this.lastBlackoutEnd = -999;
    this.nextId = 1;
    this.playerHistory = [];
    this.clock = 0;
  }

  /** Hazard cost toward the max 7 hazards rule (splitter children count too). */
  hazardCost(): number {
    return (
      this.walls.length +
      this.bouncers.length +
      this.splitters.length * 2 +
      this.homings.length +
      this.lasers.length +
      this.wells.length +
      this.fans.length +
      this.zones.length
    );
  }

  activeWells(): number {
    let n = 0;
    for (const w of this.wells) if (w.state === 'active') n++;
    return n;
  }

  laserBusy(): boolean {
    return this.lasers.length > 0;
  }

  fanBusy(): boolean {
    return this.fans.length > 0 || this.fanClear > 0;
  }

  zoneActive(): SpeedZone | null {
    for (const z of this.zones) if (z.state === 'active') return z;
    return null;
  }

  fanAt(): Fan | null {
    return this.fans.length > 0 ? this.fans[0] : null;
  }

  activeFanAt(): Fan | null {
    for (const f of this.fans) if (f.state === 'active') return f;
    return null;
  }

  /** True while the fan zone (hub +- 340) is dangerous or about to be. */
  inFanZone(x: number): boolean {
    for (const f of this.fans) if (Math.abs(x - f.x) < 340) return true;
    return false;
  }

  blackoutIntensity(): number {
    const b = this.blackout;
    if (b.state !== 'on') return 0;
    const elapsed = b.duration - b.onLeft;
    const fadeIn = clamp(elapsed / MECH.blackout.fade, 0, 1);
    const fadeOut = clamp(b.onLeft / MECH.blackout.fade, 0, 1);
    return Math.min(fadeIn, fadeOut);
  }

  // ------------------------------------------------------------------------
  // Spawning
  // ------------------------------------------------------------------------

  private wallBase(kind: WallKind, speed: number, h: number, y?: number): WallEntity {
    return {
      id: this.nextId++,
      kind,
      mech: null,
      x: 500,
      y: y ?? MECH.spawnY,
      w: this.fieldW,
      h,
      vy: speed,
      gapWidth: 0,
      gaps: [],
      moveVx: 0,
      moveDir: 1,
      moveMin: 0,
      moveMax: 0,
      driftVx: 0,
      triggered: false,
      triggerT: 0,
      triggerDur: 1.2,
      closeIndex: -1,
      closeFrom: 0,
      shrinkIndex: -1,
      shrinkFrom: 0,
      shrinkTo: 0,
      age: 0,
      flipDelay: MECH.mirror.preview,
      flipDur: MECH.mirror.flipTime,
      flipT: 0,
      flipping: false,
      flipped: false,
      flipFrom: [],
      gauntlet: false,
      nearMissed: false,
    };
  }

  spawnWall(kind: 'WG' | 'DG', gaps: readonly WallGap[], speed: number, opts: { gauntlet?: boolean; y?: number } = {}): WallEntity {
    const wall = this.wallBase(kind, speed, MECH.wallH, opts.y);
    wall.gaps = gaps.map((g) => ({ ...g }));
    wall.gapWidth = gaps.length > 0 ? gaps[0].width : 0;
    wall.gauntlet = opts.gauntlet === true;
    this.walls.push(wall);
    return wall;
  }

  spawnST(centre: number, speed: number, gap = 300): WallEntity {
    const wall = this.wallBase('ST', speed, MECH.wallH);
    wall.gaps = [{ centre, width: gap }];
    wall.gapWidth = gap;
    wall.shrinkIndex = 0;
    wall.shrinkFrom = gap;
    wall.shrinkTo = 230;
    wall.triggerDur = 1.2;
    this.walls.push(wall);
    return wall;
  }

  spawnDR(centre: number, gap: number, speed: number): WallEntity {
    const wall = this.wallBase('DR', speed, MECH.wallH);
    wall.gaps = [{ centre, width: gap }];
    wall.gapWidth = gap;
    wall.driftVx = 120;
    wall.moveDir = 1;
    this.walls.push(wall);
    return wall;
  }

  spawnMG(
    centre: number,
    gap: number,
    speed: number,
    opts: { centre?: number; lateral?: number; range?: number; gauntlet?: boolean; y?: number } = {},
  ): WallEntity {
    const wall = this.wallBase('MG', speed, MECH.wallH, opts.y);
    wall.mech = 'MG';
    wall.gapWidth = gap;
    wall.gaps = [{ centre: opts.centre ?? centre, width: gap }];
    if (opts.range !== undefined) {
      const base = opts.centre ?? centre;
      wall.moveMin = base - opts.range;
      wall.moveMax = base + opts.range;
      wall.moveVx = opts.lateral ?? 180;
    } else {
      wall.moveMin = gap / 2 + 120;
      wall.moveMax = this.fieldW - gap / 2 - 120;
      wall.moveVx = opts.lateral ?? 180;
    }
    wall.gaps[0].centre = clamp(wall.gaps[0].centre, wall.moveMin, wall.moveMax);
    wall.moveDir = Math.random() < 0.5 ? -1 : 1;
    wall.gauntlet = opts.gauntlet === true;
    this.walls.push(wall);
    return wall;
  }

  spawnCG(
    fixedCentre: number,
    fixedGap: number,
    closeCentre: number,
    closeGap: number,
    speed: number,
    opts: { gauntlet?: boolean; y?: number } = {},
  ): WallEntity {
    const wall = this.wallBase('CG', speed, MECH.wallH, opts.y);
    wall.mech = 'CG';
    wall.gaps = [
      { centre: fixedCentre, width: fixedGap },
      { centre: closeCentre, width: closeGap },
    ];
    wall.gapWidth = fixedGap;
    wall.closeIndex = 1;
    wall.closeFrom = closeGap;
    wall.triggerDur = 1.2;
    wall.gauntlet = opts.gauntlet === true;
    this.walls.push(wall);
    return wall;
  }

  spawnMF(
    gaps: readonly WallGap[],
    speed: number,
    preview: number,
    flipDur: number,
    opts: { gauntlet?: boolean; y?: number } = {},
  ): WallEntity {
    const wall = this.wallBase('MF', speed, MECH.wallH, opts.y);
    wall.mech = 'MF';
    wall.gaps = gaps.map((g) => ({ ...g }));
    wall.gapWidth = gaps.length > 0 ? gaps[0].width : 0;
    wall.flipDelay = preview;
    wall.flipDur = flipDur;
    wall.flipFrom = gaps.map((g) => g.centre);
    wall.gauntlet = opts.gauntlet === true;
    this.walls.push(wall);
    return wall;
  }

  spawnBN(x: number, speed: number, opts: { gauntlet?: boolean; y?: number } = {}): Bouncer {
    const b: Bouncer = {
      id: this.nextId++,
      kind: 'BN',
      x: clamp(x, 40, this.fieldW - 40),
      y: opts.y ?? -MECH.bouncer.h / 2 - 24,
      w: MECH.bouncer.w,
      h: MECH.bouncer.h,
      v: speed,
      state: 'fall1',
      timer: 0,
      pullVx: 0,
      phase: Math.random() * TAU,
      gauntlet: opts.gauntlet === true,
    };
    this.bouncers.push(b);
    return b;
  }

  spawnLS(
    side: 'left' | 'right',
    opts: { warn?: number; sweep?: number; speed?: number; gauntlet?: boolean } = {},
  ): Laser {
    const warnDur = opts.warn ?? MECH.laser.warn;
    // Default sweep: 380 u/s across 1100 units = 2.89 s. Scripts pass their exact sweep duration.
    const sweepDur = opts.sweep ?? (opts.speed ? (this.fieldW + MECH.laser.width) / opts.speed : MECH.laser.crossing);
    const l: Laser = {
      id: this.nextId++,
      kind: 'LS',
      side,
      state: 'warn',
      t: 0,
      warnDur,
      sweepDur,
      x: side === 'left' ? -MECH.laser.width / 2 : this.fieldW + MECH.laser.width / 2,
      gauntlet: opts.gauntlet === true,
    };
    this.lasers.push(l);
    return l;
  }

  spawnSP(centre: number, speed: number, opts: { gauntlet?: boolean; y?: number } = {}): Splitter {
    const s: Splitter = {
      id: this.nextId++,
      kind: 'SP',
      x: clamp(centre, MECH.splitter.w / 2 + 10, this.fieldW - MECH.splitter.w / 2 - 10),
      y: opts.y ?? -MECH.splitter.h / 2 - 24,
      w: MECH.splitter.w,
      h: MECH.splitter.h,
      v: speed,
      splitT: 0,
      splitting: false,
      phase: Math.random() * TAU,
      gauntlet: opts.gauntlet === true,
    };
    this.splitters.push(s);
    return s;
  }

  spawnHM(
    x: number,
    speed: number,
    opts: { speedScale?: number; maxLateral?: number; lockY?: number; gauntlet?: boolean; y?: number } = {},
  ): Homing {
    const h: Homing = {
      id: this.nextId++,
      kind: 'HM',
      x: clamp(x, 40, this.fieldW - 40),
      y: opts.y ?? -MECH.homing.h / 2 - 24,
      w: MECH.homing.w,
      h: MECH.homing.h,
      v: speed,
      speedScale: opts.speedScale ?? MECH.homing.firstScale,
      maxLateral: opts.maxLateral ?? MECH.homing.steer,
      lockY: opts.lockY ?? MECH.homing.lockY,
      locked: false,
      lockedAt: -1,
      age: 0,
      phase: Math.random() * TAU,
      gauntlet: opts.gauntlet === true,
    };
    this.homings.push(h);
    return h;
  }

  spawnGW(x: number, opts: { warn?: number; active?: number; gauntlet?: boolean } = {}): Well {
    const w: Well = {
      id: this.nextId++,
      kind: 'GW',
      x: clamp(x, 60, this.fieldW - 60),
      y: MECH.well.y,
      state: 'warn',
      t: 0,
      warnDur: opts.warn ?? MECH.well.warn,
      activeDur: opts.active ?? MECH.well.active,
      gauntlet: opts.gauntlet === true,
    };
    this.wells.push(w);
    return w;
  }

  spawnFN(hubX: number, opts: { warn?: number; active?: number; gauntlet?: boolean } = {}): Fan {
    const f: Fan = {
      id: this.nextId++,
      kind: 'FN',
      x: clamp(hubX, 360, this.fieldW - 360),
      y: MECH.fan.y,
      state: 'warn',
      t: 0,
      warnDur: opts.warn ?? MECH.fan.warn,
      activeDur: opts.active ?? MECH.fan.active,
      angle: 0,
      gauntlet: opts.gauntlet === true,
    };
    this.fans.push(f);
    return f;
  }

  spawnSZ(x: number, width: number = MECH.zone.width, opts: { warn?: number; active?: number; gauntlet?: boolean } = {}): SpeedZone {
    const half = width / 2;
    const z: SpeedZone = {
      id: this.nextId++,
      kind: 'SZ',
      x: clamp(x, half + 10, this.fieldW - half - 10),
      width,
      state: 'warn',
      t: 0,
      warnDur: opts.warn ?? MECH.zone.warn,
      activeDur: opts.active ?? MECH.zone.active,
      gauntlet: opts.gauntlet === true,
    };
    this.zones.push(z);
    return z;
  }

  /** Start a blackout warning. Returns false when one is already running. */
  startBlackout(duration: number = MECH.blackout.duration, gauntlet = false, warn: number = MECH.blackout.warn): boolean {
    if (this.blackout.state !== 'off') return false;
    this.blackout = {
      state: 'warn',
      warnLeft: warn,
      warnDur: warn,
      onLeft: duration,
      duration,
      gauntlet,
    };
    this.blackoutsStarted++;
    return true;
  }

  // ------------------------------------------------------------------------
  // Update
  // ------------------------------------------------------------------------

  update(dt: number, env: MechEnv): void {
    this.clock += dt;
    this.playerHistory.push({ t: this.clock, x: env.playerX });
    while (this.playerHistory.length > 2 && this.playerHistory[1].t < this.clock - 0.6) this.playerHistory.shift();

    const sdt = dt * env.slow;
    const H = 1000;

    // Cooldowns run in real time.
    if (this.laserCooldown > 0) this.laserCooldown = Math.max(0, this.laserCooldown - dt);
    if (this.mirrorCooldown > 0) this.mirrorCooldown = Math.max(0, this.mirrorCooldown - dt);
    if (this.fanClear > 0) this.fanClear = Math.max(0, this.fanClear - dt);

    // Blackout.
    const b = this.blackout;
    if (b.state === 'warn') {
      b.warnLeft -= dt;
      if (b.warnLeft <= 0) {
        b.state = 'on';
        b.onLeft = b.duration;
      }
    } else if (b.state === 'on') {
      b.onLeft -= dt;
      if (b.onLeft <= 0) {
        b.state = 'off';
        b.onLeft = 0;
        this.lastBlackoutEnd = this.clock;
      }
    }

    // Walls.
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i];
      w.y += w.vy * sdt;
      w.age += dt;

      if (w.kind === 'MG') {
        const g = w.gaps[0];
        g.centre += w.moveVx * w.moveDir * sdt;
        if (g.centre <= w.moveMin) {
          g.centre = w.moveMin;
          w.moveDir = 1;
        } else if (g.centre >= w.moveMax) {
          g.centre = w.moveMax;
          w.moveDir = -1;
        }
      } else if (w.kind === 'DR') {
        const g = w.gaps[0];
        g.centre += w.driftVx * w.moveDir * sdt;
        if (g.centre <= 250) {
          g.centre = 250;
          w.moveDir = 1;
        } else if (g.centre >= 750) {
          g.centre = 750;
          w.moveDir = -1;
        }
      } else if (w.kind === 'ST') {
        if (!w.triggered && w.y >= 150) {
          w.triggered = true;
          w.triggerT = 0;
        }
        if (w.triggered) {
          w.triggerT = Math.min(w.triggerDur, w.triggerT + dt);
          const k = w.triggerT / w.triggerDur;
          w.gaps[w.shrinkIndex].width = lerp(w.shrinkFrom, w.shrinkTo, k);
        }
      } else if (w.kind === 'CG') {
        if (!w.triggered && w.y >= 150) {
          w.triggered = true;
          w.triggerT = 0;
          env.onBanner?.('COLLAPSING GAP');
        }
        if (w.triggered) {
          w.triggerT = Math.min(w.triggerDur, w.triggerT + dt);
          const k = w.triggerT / w.triggerDur;
          w.gaps[w.closeIndex].width = lerp(w.closeFrom, 0, k);
        }
      } else if (w.kind === 'MF') {
        // Ghost of the final layout is visible from spawn; the flip starts when the wall reaches y=300.
        if (!w.flipping && w.y >= MECH.mirror.flipY) {
          w.flipping = true;
          w.flipT = 0;
        }
        if (w.flipping) {
          if (env.reducedMotion) w.flipDur = MECH.mirror.reduceFlip;
          w.flipT = Math.min(w.flipDur, w.flipT + dt);
          const k = w.flipDur > 0 ? easeInOut(w.flipT / w.flipDur) : 1;
          for (let gi = 0; gi < w.gaps.length; gi++) {
            const from = w.flipFrom[gi] ?? w.gaps[gi].centre;
            w.gaps[gi].centre = lerp(from, this.fieldW - from, k);
          }
          if (w.flipT >= w.flipDur) w.flipped = true;
        }
      }

      if (w.y - w.h / 2 > H + 70) {
        this.walls.splice(i, 1);
      }
    }

    // Bouncers.
    for (let i = this.bouncers.length - 1; i >= 0; i--) {
      const bn = this.bouncers[i];
      if (bn.pullVx !== 0) {
        bn.x = clamp(bn.x + bn.pullVx * sdt, 34, this.fieldW - 34);
      }
      switch (bn.state) {
        case 'fall1':
          bn.y += bn.v * MECH.bouncer.firstScale * sdt;
          if (bn.y >= MECH.bouncer.bottom) {
            bn.y = MECH.bouncer.bottom;
            bn.state = 'pause1';
            bn.timer = MECH.bouncer.pause1;
          }
          break;
        case 'pause1':
          bn.timer -= dt;
          if (bn.timer <= 0) bn.state = 'rise';
          break;
        case 'rise':
          bn.y -= ((MECH.bouncer.bottom - MECH.bouncer.top) / MECH.bouncer.riseTime) * sdt;
          if (bn.y <= MECH.bouncer.top) {
            bn.y = MECH.bouncer.top;
            bn.state = 'pause2';
            bn.timer = MECH.bouncer.pause2;
          }
          break;
        case 'pause2':
          bn.timer -= dt;
          if (bn.timer <= 0) {
            bn.state = 'fall2';
            // No pull while it rises; after the second pause it falls again at 1.15v.
            bn.pullVx = 0;
          }
          break;
        case 'fall2':
          bn.y += bn.v * MECH.bouncer.secondScale * sdt;
          break;
      }
      if (bn.y - bn.h / 2 > H + 70) this.bouncers.splice(i, 1);
    }

    // Lasers.
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.t += dt;
      if (l.state === 'warn') {
        if (l.t >= l.warnDur) {
          l.state = 'sweep';
          l.t = 0;
        }
        l.x = l.side === 'left' ? -MECH.laser.width / 2 : this.fieldW + MECH.laser.width / 2;
      } else {
        const k = clamp(l.t / l.sweepDur, 0, 1);
        const from = l.side === 'left' ? -MECH.laser.width / 2 : this.fieldW + MECH.laser.width / 2;
        const to =
          l.side === 'left'
            ? this.fieldW - MECH.laser.safeLane - MECH.laser.width / 2
            : MECH.laser.safeLane + MECH.laser.width / 2;
        l.x = lerp(from, to, k);
        if (k >= 1) {
          this.lasers.splice(i, 1);
          this.laserCooldown = Math.max(this.laserCooldown, MECH.laser.cooldown);
        }
      }
    }

    // Splitters.
    for (let i = this.splitters.length - 1; i >= 0; i--) {
      const s = this.splitters[i];
      if (!s.splitting) {
        s.y += s.v * MECH.splitter.firstScale * sdt;
        if (s.y >= MECH.splitter.splitY) {
          s.splitting = true;
          s.splitT = 0.0001;
        }
      } else if (s.splitT < 1) {
        s.y += s.v * MECH.splitter.firstScale * sdt;
        s.splitT = Math.min(1, s.splitT + dt / MECH.splitter.splitTime);
      } else {
        s.y += s.v * MECH.splitter.childScale * sdt;
      }
      if (s.y - s.h / 2 > H + 70) this.splitters.splice(i, 1);
    }

    // Homing motes.
    const wellOn = this.activeWells() > 0;
    for (let i = this.homings.length - 1; i >= 0; i--) {
      const h = this.homings[i];
      h.age += dt;
      if (!h.locked) {
        h.y += h.v * h.speedScale * sdt;
        // Gravity wells turn its steering off.
        if (!wellOn) {
          const laggedX = this.laggedPlayerX();
          const dx = laggedX - h.x;
          if (Math.abs(dx) > 0.5) {
            const step = Math.min(Math.abs(dx), h.maxLateral * sdt);
            h.x = clamp(h.x + Math.sign(dx) * step, 30, this.fieldW - 30);
          }
        }
        if (h.y >= h.lockY) {
          h.y = h.lockY;
          h.locked = true;
          h.lockedAt = this.clock;
        }
      } else {
        h.y += h.v * MECH.homing.lockScale * sdt;
      }
      if (h.y - h.h / 2 > H + 70) this.homings.splice(i, 1);
    }

    // Gravity wells.
    for (let i = this.wells.length - 1; i >= 0; i--) {
      const w = this.wells[i];
      w.t += dt;
      if (w.state === 'warn' && w.t >= w.warnDur) {
        w.state = 'active';
        w.t = 0;
      } else if (w.state === 'active' && w.t >= w.activeDur) {
        this.wells.splice(i, 1);
      }
    }

    // Fans.
    for (let i = this.fans.length - 1; i >= 0; i--) {
      const f = this.fans[i];
      f.t += dt;
      if (f.state === 'warn' && f.t >= f.warnDur) {
        f.state = 'active';
        f.t = 0;
        f.angle = 0;
      } else if (f.state === 'active') {
        f.angle += MECH.fan.speed * dt;
        if (f.t >= f.activeDur) {
          this.fans.splice(i, 1);
          this.fanClear = Math.max(this.fanClear, MECH.fan.clearAfter);
        }
      }
    }

    // Speed zones.
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t += dt;
      if (z.state === 'warn' && z.t >= z.warnDur) {
        z.state = 'active';
        z.t = 0;
      } else if (z.state === 'active' && z.t >= z.activeDur) {
        this.zones.splice(i, 1);
      }
    }
  }

  private laggedPlayerX(): number {
    const target = this.clock - MECH.homing.lag;
    for (let i = this.playerHistory.length - 1; i >= 0; i--) {
      if (this.playerHistory[i].t <= target) return this.playerHistory[i].x;
    }
    return this.playerHistory.length > 0 ? this.playerHistory[0].x : 500;
  }

  /**
   * Gravity well pull and speed zone effect on free hazards (SG, PR, BN, FS, DS, HM).
   * Walls, MG, splitters, CG and fans ignore both fields.
   */
  applyFields(dt: number, obstacles: Obstacle[]): void {
    const well = this.wells.find((w) => w.state === 'active') ?? null;
    for (const o of obstacles) {
      if (!o.free) {
        o.pullVx = 0;
        continue;
      }
      if (well && Math.abs(o.x - well.x) <= MECH.well.radius) {
        const dir = well.x >= o.x ? 1 : -1;
        const next = (o.pullVx ?? 0) + dir * MECH.well.accel * dt;
        o.pullVx = clamp(next, -MECH.well.maxPull, MECH.well.maxPull);
      } else {
        o.pullVx = 0;
      }
    }
    for (const b of this.bouncers) {
      if (well && Math.abs(b.x - well.x) <= MECH.well.radius) {
        const dir = well.x >= b.x ? 1 : -1;
        b.pullVx = clamp(b.pullVx + dir * MECH.well.accel * dt, -MECH.well.maxPull, MECH.well.maxPull);
      } else {
        b.pullVx = 0;
      }
    }
  }

  /** Extra fall-speed factor for a free hazard inside an active Speed Zone (1.35x). */
  speedFactor(o: Pick<Obstacle, 'x' | 'free'>): number {
    if (!o.free) return 1;
    const z = this.zoneActive();
    if (!z) return 1;
    return Math.abs(o.x - z.x) <= z.width / 2 ? MECH.zone.factor : 1;
  }

  /** First hazard that touches the orb this frame, or null. */
  hitTest(px: number, py: number, hitR: number): MechHit | null {
    const inset = 2.5;

    for (const w of this.walls) {
      const segments = wallSegments(w, this.fieldW);
      for (const seg of segments) {
        if (
          circleHitsRect(
            px, py, hitR,
            seg.x + inset, w.y - w.h / 2 + inset,
            Math.max(1, seg.w - inset * 2), Math.max(1, w.h - inset * 2),
          )
        ) {
          return { mech: w.kind, destructible: false, x: seg.x + seg.w / 2, y: w.y, w: seg.w, h: w.h, ref: w };
        }
      }
    }

    for (const b of this.bouncers) {
      if (
        circleHitsRect(px, py, hitR, b.x - b.w / 2 + inset, b.y - b.h / 2 + inset, b.w - inset * 2, b.h - inset * 2)
      ) {
        return { mech: 'BN', destructible: true, x: b.x, y: b.y, w: b.w, h: b.h, ref: b };
      }
    }

    for (const s of this.splitters) {
      for (const seg of splitterRects(s)) {
        if (
          circleHitsRect(px, py, hitR, seg.x + inset, s.y - s.h / 2 + inset, Math.max(1, seg.w - inset * 2), s.h - inset * 2)
        ) {
          return { mech: 'SP', destructible: true, x: seg.x + seg.w / 2, y: s.y, w: seg.w, h: s.h, ref: s };
        }
      }
    }

    for (const h of this.homings) {
      if (
        circleHitsRect(px, py, hitR, h.x - h.w / 2 + inset, h.y - h.h / 2 + inset, h.w - inset * 2, h.h - inset * 2)
      ) {
        return { mech: 'HM', destructible: true, x: h.x, y: h.y, w: h.w, h: h.h, ref: h };
      }
    }

    for (const l of this.lasers) {
      if (l.state !== 'sweep') continue;
      if (circleHitsRect(px, py, hitR, l.x - MECH.laser.width / 2 + inset, -40, MECH.laser.width - inset * 2, 1100)) {
        return { mech: 'LS', destructible: false, x: l.x, y: py, w: MECH.laser.width, h: 100, ref: l };
      }
    }

    for (const f of this.fans) {
      if (f.state !== 'active') continue;
      const armHit = MECH.fan.armW / 2 - inset + hitR;
      for (const arm of fanArms(f)) {
        if (distToSegment(px, py, arm.ax, arm.ay, arm.bx, arm.by) <= armHit) {
          const cx = clamp(px, f.x - MECH.fan.armLen, f.x + MECH.fan.armLen);
          const cy = clamp(py, f.y - MECH.fan.armLen, f.y + MECH.fan.armLen);
          return { mech: 'FN', destructible: false, x: cx, y: cy, w: 60, h: 60, ref: f };
        }
      }
    }

    return null;
  }

  /** Remove a destructible mechanic after a shield smash. Walls, lasers and fans stay. */
  smash(hit: MechHit): boolean {
    if (!hit.destructible) return false;
    const remove = <T extends { id: number }>(list: T[], ref: T): boolean => {
      const idx = list.indexOf(ref);
      if (idx < 0) return false;
      list.splice(idx, 1);
      return true;
    };
    if (hit.ref.kind === 'BN') return remove(this.bouncers, hit.ref as Bouncer);
    if (hit.ref.kind === 'SP') return remove(this.splitters, hit.ref as Splitter);
    if (hit.ref.kind === 'HM') return remove(this.homings, hit.ref as Homing);
    return false;
  }

  /** Bomb: clear every hazard (walls, mechanics, wells, fans, zones). */
  clearAll(): number {
    let cleared = 0;
    cleared += this.walls.length + this.bouncers.length + this.splitters.length + this.homings.length;
    cleared += this.lasers.length + this.wells.length + this.fans.length + this.zones.length;
    this.walls.length = 0;
    this.bouncers.length = 0;
    this.splitters.length = 0;
    this.homings.length = 0;
    this.lasers.length = 0;
    this.wells.length = 0;
    this.fans.length = 0;
    this.zones.length = 0;
    return cleared;
  }

  /** Drop all active scripted hazards when a gauntlet window closes. */
  clearGauntletField(): void {
    for (let i = this.walls.length - 1; i >= 0; i--) if (this.walls[i].gauntlet) this.walls.splice(i, 1);
    for (let i = this.bouncers.length - 1; i >= 0; i--) if (this.bouncers[i].gauntlet) this.bouncers.splice(i, 1);
    for (let i = this.lasers.length - 1; i >= 0; i--) if (this.lasers[i].gauntlet) this.lasers.splice(i, 1);
    for (let i = this.splitters.length - 1; i >= 0; i--) if (this.splitters[i].gauntlet) this.splitters.splice(i, 1);
    for (let i = this.homings.length - 1; i >= 0; i--) if (this.homings[i].gauntlet) this.homings.splice(i, 1);
    for (let i = this.wells.length - 1; i >= 0; i--) if (this.wells[i].gauntlet) this.wells.splice(i, 1);
    for (let i = this.fans.length - 1; i >= 0; i--) if (this.fans[i].gauntlet) this.fans.splice(i, 1);
    for (let i = this.zones.length - 1; i >= 0; i--) if (this.zones[i].gauntlet) this.zones.splice(i, 1);
    if (this.blackout.gauntlet && this.blackout.state !== 'off') this.endBlackout();
  }

  endBlackout(): void {
    this.blackout.state = 'off';
    this.blackout.warnLeft = 0;
    this.blackout.onLeft = 0;
  }
}

/** Helper for safe lane checks (used by the gauntlet tests and the spawner). */
export function canReach(fromCentre: number, toCentre: number, spawnInterval: number): boolean {
  return Math.abs(toCentre - fromCentre) <= 520 * spawnInterval;
}
