/**
 * BOSS 04 — ECHO CORE (level 60).
 *
 * Data, deterministic gate schedule, sweeper geometry, save helpers and HUD
 * metadata. Everything here is DOM-free so tests, the bot and the engine share
 * the exact same numbers.
 */

import { readBool, readNumber, writeBool, writeNumber } from './storage';

export const BOSS4 = {
  level: 60,
  id: 'echo-core',
  index: 4,
  nameEn: 'Echo Core',
  nameZh: '回声核心',
  theme: '#38E07B',
  totalPips: 45,
  phases: 3,
  pipsPerPhase: 15,
  waves: 45,
  levelTime: 90,
  speedCap: 1400,
  gapFloorPhone: 128,
  gapFloorIpad: 276,
  gateHeight: 120,
  gateHeightPhone: 120,
  gateHeightIpad: 180,
  spawnY: -60,
  startDelay: 1.0,
  safePause: 1.0,
  fadeMs: 200,
  fadeSeconds: 0.2,
  sweeperFactor: 0.4,
  sweeperSpeed: 496,
  sweeperW: 32,
  sweeperH: 26,
  sweeperMargin: 8,
  phaseGap: 4,
  hud: {
    phoneBarW: 240,
    phoneBarH: 12,
    ipadBarW: 480,
    ipadBarH: 16,
    border: '#171233',
    fill: '#38E07B',
    empty: '#2B2456',
    nameColor: '#F4F1FF',
    nameSize: 15,
    phaseColor: '#A9A3C9',
    phaseSize: 13,
  },
} as const;

export type Boss4ArenaId = 'phone' | 'ipad';
export type Boss4PhaseId = 1 | 2 | 3;

export interface Boss4Arena {
  id: Boss4ArenaId;
  contentW: number;
  contentH: number;
  lanes: number;
  gapFloor: number;
  gateHeight: number;
  /** Gap widths for phases 1, 2 and 3, always at or above the floor. */
  gapWidths: readonly [number, number, number];
}

export const BOSS4_ARENAS: Readonly<Record<Boss4ArenaId, Boss4Arena>> = Object.freeze({
  phone: {
    id: 'phone',
    contentW: 343,
    contentH: 720,
    lanes: 5,
    gapFloor: 128,
    gateHeight: 120,
    gapWidths: [168, 156, 144] as const,
  },
  ipad: {
    id: 'ipad',
    contentW: 740,
    contentH: 1024,
    lanes: 7,
    gapFloor: 276,
    gateHeight: 180,
    gapWidths: [362, 336, 310] as const,
  },
});

export interface Boss4PhaseDef {
  phase: Boss4PhaseId;
  nameKey: 'boss4.p1' | 'boss4.p2' | 'boss4.p3';
  pips: 15;
  waves: number;
  speed: number;
  phoneGap: number;
  ipadGap: number;
  inside: number;
  between: number;
  groupSizes: readonly number[];
  lanes: readonly number[];
  sweepers: boolean;
}

/** Phase table copied from the brief. Speeds never ramp at runtime. */
export const BOSS4_PHASES: readonly Boss4PhaseDef[] = Object.freeze([
  {
    phase: 1,
    nameKey: 'boss4.p1',
    pips: 15,
    waves: 15,
    speed: 1040,
    phoneGap: 168,
    ipadGap: 362,
    inside: 0.55,
    between: 1.1,
    groupSizes: [2, 2, 2, 2, 2, 2, 2, 1],
    lanes: [3, 2, 4, 1, 5, 3, 2, 4],
    sweepers: false,
  },
  {
    phase: 2,
    nameKey: 'boss4.p2',
    pips: 15,
    waves: 15,
    speed: 1140,
    phoneGap: 156,
    ipadGap: 336,
    inside: 0.5,
    between: 1.2,
    groupSizes: [3, 3, 3, 3, 3],
    lanes: [3, 1, 5, 2, 4],
    sweepers: false,
  },
  {
    phase: 3,
    nameKey: 'boss4.p3',
    pips: 15,
    waves: 15,
    speed: 1240,
    phoneGap: 144,
    ipadGap: 310,
    inside: 0.5,
    between: 1.0,
    groupSizes: [2, 2, 2, 2, 2, 2, 2, 1],
    lanes: [2, 4, 2, 4, 3, 2, 4, 2],
    sweepers: true,
  },
]);

export interface Boss4GateDef {
  wave: number;
  phase: Boss4PhaseId;
  group: number;
  index: number;
  count: number;
  lane: number;
  centre: number;
  gapWidth: number;
  speed: number;
  time: number;
  /** True for the last (single) group in P1 and P3. */
  single: boolean;
}

export interface Boss4SweeperDef {
  id: number;
  phase: Boss4PhaseId;
  group: number;
  spawnTime: number;
  speed: number;
  side: 'left' | 'right';
  y: number;
  w: number;
  h: number;
  minX: number;
  maxX: number;
  gapCentre: number;
  gapWidth: number;
  expiresAt: number;
}

export interface Boss4GroupDef {
  phase: Boss4PhaseId;
  group: number;
  startTime: number;
  lanes: number[];
  waves: number[];
  sweeper: Boss4SweeperDef | null;
}

export interface Boss4Schedule {
  gates: Boss4GateDef[];
  groups: Boss4GroupDef[];
  sweepers: Boss4SweeperDef[];
  /** Absolute time when the last gate spawns. */
  lastGateAt: number;
  /** Absolute time when the last gate leaves the bottom edge. */
  lastGateExitAt: number;
  /** Absolute time when the level clear runs (safe pause + core fade). */
  clearAt: number;
}

export interface Boss4GateLogEntry {
  t: number;
  event: string;
  wave?: number;
  phase?: number;
  group?: number;
  clean?: boolean;
  pip?: number;
  pips?: number;
  gap?: number;
  centre?: number;
  speed?: number;
  side?: string;
  minX?: number;
  maxX?: number;
  pause?: number;
  ms?: number;
  [key: string]: number | string | boolean | undefined;
}

export interface Boss4Info {
  active: boolean;
  pips: number;
  phase: Boss4PhaseId;
  phaseIndex: number;
  phasePips: number;
  totalPips: number;
  pipsPerPhase: number;
  wavesSpawned: number;
  wavesCleared: number;
  finished: boolean;
  clearing: boolean;
  coreAlpha: number;
  nextGateAt: number | null;
  nextGateWave: number | null;
  sweepers: number;
  log: Boss4GateLogEntry[];
}

export interface Boss4SaveKeys {
  intro: 'nd.boss4Intro';
  best: 'nd.boss4Best';
}

/** The ONLY two storage keys for BOSS 04. */
export const BOSS4_SAVE_KEYS: Boss4SaveKeys = Object.freeze({
  intro: 'nd.boss4Intro',
  best: 'nd.boss4Best',
});

export function boss4IntroSeen(): boolean {
  return readBool(BOSS4_SAVE_KEYS.intro, false);
}

/** Mark the intro as played once. Returns true only on the first call. */
export function markBoss4IntroSeen(): boolean {
  if (boss4IntroSeen()) return false;
  writeBool(BOSS4_SAVE_KEYS.intro, true);
  return true;
}

export function readBoss4IntroSeen(): boolean {
  return boss4IntroSeen();
}

export function readBoss4Best(): number {
  const raw = Math.floor(readNumber(BOSS4_SAVE_KEYS.best, 0));
  return Math.max(0, Math.min(BOSS4.totalPips, raw));
}

/** Best cleared pip count only rises; values clamp to 0..45. */
export function recordBoss4Best(pips: number): number {
  const safe = Math.max(0, Math.min(BOSS4.totalPips, Math.floor(Number.isFinite(pips) ? pips : 0)));
  const best = Math.max(readBoss4Best(), safe);
  writeNumber(BOSS4_SAVE_KEYS.best, best);
  return best;
}

export function boss4ArenaFor(viewportWidth: number): Boss4Arena {
  return viewportWidth >= 680 ? BOSS4_ARENAS.ipad : BOSS4_ARENAS.phone;
}

export function boss4Phase(phase: Boss4PhaseId | number): Boss4PhaseDef {
  return BOSS4_PHASES[Math.max(0, Math.min(2, Math.floor(phase) - 1))];
}

/** Gap width for a phase, never below the arena floor. */
export function boss4GapWidth(phase: Boss4PhaseId | number, arena: Boss4ArenaId | Boss4Arena = 'phone'): number {
  const a = typeof arena === 'string' ? BOSS4_ARENAS[arena] : arena;
  const p = boss4Phase(phase);
  const raw = a.id === 'ipad' ? p.ipadGap : p.phoneGap;
  return Math.max(a.gapFloor, raw);
}

/** World-x centre of a lane inside the centred phone/iPad content area. */
export function boss4LaneCentre(lane: number, arena: Boss4ArenaId | Boss4Arena = 'phone', worldW = 1000): number {
  const a = typeof arena === 'string' ? BOSS4_ARENAS[arena] : arena;
  const offset = (worldW - a.contentW) / 2;
  const clampedLane = Math.max(1, Math.min(a.lanes, lane));
  return offset + ((clampedLane - 0.5) * a.contentW) / a.lanes;
}

/** Gate travel time from the top edge to the bottom edge. */
export function boss4GateTravelSeconds(phase: Boss4PhaseDef, worldH = 1000): number {
  const h = BOSS4.gateHeightPhone;
  return (worldH + h / 2 - BOSS4.spawnY) / phase.speed;
}

/** Debounce helper for the "gap between pair gates >= 400 px" rule. */
export function boss4GateEdgeGap(phase: Boss4PhaseDef): number {
  return phase.inside * phase.speed - BOSS4.gateHeightPhone;
}

/**
 * Side corridor for a P3 sweeper. The sweeper centre is clamped so the whole
 * sweeper body stays outside the open gap span.
 */
export function boss4SweeperRange(
  gapCentre: number,
  gapWidth: number,
  arena: Boss4ArenaId | Boss4Arena = 'phone',
  worldW = 1000,
): { side: 'left' | 'right'; minX: number; maxX: number } {
  const half = BOSS4.sweeperW / 2;
  const margin = BOSS4.sweeperMargin;
  const gapLeft = gapCentre - gapWidth / 2;
  const gapRight = gapCentre + gapWidth / 2;
  void arena;
  // Sweep the OUTER side of the gap. This keeps the sweeper out of the open
  // gap span and out of the lane-to-lane path between mirror pairs (2 <-> 4).
  if (gapCentre <= worldW / 2) {
    const minX = half + margin;
    const maxX = Math.max(minX, gapLeft - half - margin);
    return { side: 'left', minX, maxX };
  }
  const minX = Math.min(worldW - half - margin, gapRight + half + margin);
  const maxX = worldW - half - margin;
  return { side: 'right', minX, maxX };
}

/** True when the sweeper body is fully outside the open gap span. */
export function boss4SweeperOutsideGap(
  sweeperX: number,
  gapCentre: number,
  gapWidth: number,
  sweeperW = BOSS4.sweeperW,
): boolean {
  const left = sweeperX - sweeperW / 2;
  const right = sweeperX + sweeperW / 2;
  const gapLeft = gapCentre - gapWidth / 2;
  const gapRight = gapCentre + gapWidth / 2;
  return right <= gapLeft + 1e-9 || left >= gapRight - 1e-9;
}

/**
 * Deterministic fixed schedule. Every run gets the same gate times, gap
 * centres, gap widths and phase speeds. No randomness.
 */
export function boss4Schedule(
  arena: Boss4ArenaId | Boss4Arena = 'phone',
  worldW = 1000,
  worldH = 1000,
): Boss4Schedule {
  const a = typeof arena === 'string' ? BOSS4_ARENAS[arena] : arena;
  const gates: Boss4GateDef[] = [];
  const groups: Boss4GroupDef[] = [];
  const sweepers: Boss4SweeperDef[] = [];
  let wave = 1;
  let cursor = BOSS4.startDelay;
  let sweeperId = 1;
  let lastGateAt = 0;

  for (const phase of BOSS4_PHASES) {
    if (phase.phase > 1) {
      cursor = lastGateAt + phase.between;
    }
    const travel = boss4GateTravelSeconds(phase, worldH);
    for (let gi = 0; gi < phase.groupSizes.length; gi++) {
      const size = phase.groupSizes[gi];
      const lane = phase.lanes[gi];
      const centre = boss4LaneCentre(lane, a, worldW);
      const gapWidth = boss4GapWidth(phase.phase, a);
      const startTime = cursor;
      const waveList: number[] = [];
      let groupLastAt = startTime;
      for (let j = 0; j < size; j++) {
        const t = startTime + j * phase.inside;
        const waveNo = wave++;
        waveList.push(waveNo);
        gates.push({
          wave: waveNo,
          phase: phase.phase,
          group: gi,
          index: j,
          count: size,
          lane,
          centre,
          gapWidth,
          speed: phase.speed,
          time: t,
          single: size === 1,
        });
        groupLastAt = t;
      }
      let sweeper: Boss4SweeperDef | null = null;
      if (phase.sweepers) {
        const range = boss4SweeperRange(centre, gapWidth, a, worldW);
        if (!boss4SweeperOutsideGap(range.side === 'left' ? range.maxX : range.minX, centre, gapWidth)) {
          throw new Error('BOSS 04 sweeper range enters the gap span');
        }
        sweeper = {
          id: sweeperId++,
          phase: phase.phase,
          group: gi,
          spawnTime: startTime,
          speed: BOSS4.sweeperSpeed,
          side: range.side,
          y: worldH - 150,
          w: BOSS4.sweeperW,
          h: BOSS4.sweeperH,
          minX: range.minX,
          maxX: range.maxX,
          gapCentre: centre,
          gapWidth,
          expiresAt: groupLastAt + travel,
        };
        sweepers.push(sweeper);
      }
      groups.push({
        phase: phase.phase,
        group: gi,
        startTime,
        lanes: waveList.map(() => lane),
        waves: waveList,
        sweeper,
      });
      lastGateAt = groupLastAt;
      cursor = lastGateAt + phase.between;
    }
  }

  const lastPhase = BOSS4_PHASES[BOSS4_PHASES.length - 1];
  const lastGateExitAt = lastGateAt + boss4GateTravelSeconds(lastPhase, worldH);
  return {
    gates,
    groups,
    sweepers,
    lastGateAt,
    lastGateExitAt,
    clearAt: lastGateExitAt + BOSS4.safePause + BOSS4.fadeSeconds,
  };
}

/** Expected total time from level start to the clear event. */
export function boss4ExpectedDuration(arena: Boss4ArenaId | Boss4Arena = 'phone', worldH = 1000): number {
  return boss4Schedule(arena, 1000, worldH).clearAt;
}

/** Phase of a wave number (1..45). */
export function boss4PhaseForWave(wave: number): Boss4PhaseId {
  if (wave <= 15) return 1;
  if (wave <= 30) return 2;
  return 3;
}

/** Exact group-start times for tests and bots. */
export function boss4GroupStartTimes(): number[] {
  return boss4Schedule().groups.map((g) => g.startTime);
}
