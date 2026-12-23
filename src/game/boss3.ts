/**
 * BOSS 03 — LOCK CORE (level 45).
 *
 * Data, deterministic wave schedule, lane/arena geometry, save helpers and HUD
 * metadata. Everything here is DOM-free so tests, checks and the engine share
 * the exact same numbers. The live engine owns hazard movement; lock lanes are
 * read once from the player's lane at wave spawn and never re-aimed.
 */

import { readBool, readNumber, writeBool, writeNumber } from './storage';

export const BOSS3 = {
  level: 45,
  id: 'lock-core',
  index: 3,
  nameEn: 'Lock Core',
  nameZh: '锁定核心',
  theme: '#FFD36B',
  gateTheme: '#35F2FF',
  totalPips: 36,
  phases: 3,
  pipsPerPhase: 12,
  waves: 36,
  levelTime: 75,
  /** Brief cap for every LOCK CORE speed. Phase speeds stay below it. */
  speedCap: 1216,
  laneWidthPhone: 68,
  laneWidthIpad: 98,
  markLineWidth: 2,
  markColor: '#FFD36B',
  gateColor: '#35F2FF',
  gateWarning: 0.7,
  startDelay: 1.0,
  safePause: 1.0,
  fadeMs: 200,
  fadeSeconds: 0.2,
  hud: {
    phoneBarW: 240,
    phoneBarH: 12,
    ipadBarW: 480,
    ipadBarH: 16,
    border: '#171233',
    fill: '#FFD36B',
    empty: '#2B2456',
    nameColor: '#F4F1FF',
    nameSize: 15,
    phaseColor: '#A9A3C9',
    phaseSize: 13,
  },
} as const;

export type Boss3ArenaId = 'phone' | 'ipad';
export type Boss3PhaseId = 1 | 2 | 3;
export type Boss3WaveKind = 'lock' | 'gate';

export interface Boss3Arena {
  id: Boss3ArenaId;
  contentW: number;
  contentH: number;
  lanes: number;
  /** Nominal lane width from the brief (the lane grid fills contentW). */
  laneWidth: number;
  gapFloor: number;
  gateGap: number;
  hazardHeight: number;
}

export const BOSS3_ARENAS: Readonly<Record<Boss3ArenaId, Boss3Arena>> = Object.freeze({
  phone: {
    id: 'phone',
    contentW: 343,
    contentH: 720,
    lanes: 5,
    laneWidth: 68,
    gapFloor: 172,
    gateGap: 172,
    hazardHeight: 120,
  },
  ipad: {
    id: 'ipad',
    contentW: 740,
    contentH: 1024,
    lanes: 7,
    laneWidth: 98,
    gapFloor: 372,
    gateGap: 372,
    hazardHeight: 180,
  },
});

export interface Boss3PhaseDef {
  phase: Boss3PhaseId;
  nameKey: 'boss3.p1' | 'boss3.p2' | 'boss3.p3';
  pips: 12;
  waves: 12;
  speed: number;
  warning: number;
  gap: number;
  width: number;
  lanesCovered: 1 | 2;
}

/** Phase table copied from the brief. Speeds never ramp at runtime. */
export const BOSS3_PHASES: readonly Boss3PhaseDef[] = Object.freeze([
  {
    phase: 1,
    nameKey: 'boss3.p1',
    pips: 12,
    waves: 12,
    speed: 880,
    warning: 0.8,
    gap: 1.1,
    width: 68,
    lanesCovered: 1,
  },
  {
    phase: 2,
    nameKey: 'boss3.p2',
    pips: 12,
    waves: 12,
    speed: 940,
    warning: 0.9,
    gap: 1.2,
    width: 136,
    lanesCovered: 2,
  },
  {
    phase: 3,
    nameKey: 'boss3.p3',
    pips: 12,
    waves: 12,
    speed: 1000,
    warning: 0.85,
    gap: 1.0,
    width: 136,
    lanesCovered: 2,
  },
]);

export interface Boss3WaveDef {
  wave: number;
  phase: Boss3PhaseId;
  kind: Boss3WaveKind;
  /** Spawn gap from the previous wave (0 for wave 1). */
  gap: number;
  time: number;
  speed: number;
  warning: number;
  impactAt: number;
  /** Solid hazard width: lock pillar width or gate block width. */
  width: number;
  /** Open gate width for gate waves; 0 for lock waves. */
  gapWidth: number;
  height: number;
  lanesCovered: 1 | 2;
  gateIndex: number | null;
  blockSide: 'left' | 'right' | null;
}

export interface Boss3Schedule {
  arena: Boss3ArenaId;
  waves: Boss3WaveDef[];
  lastWaveAt: number;
  lastImpactAt: number;
  /** When the level clear runs: last impact + safe pause + core fade. */
  clearAt: number;
}

export interface Boss3Hazard {
  id: number;
  wave: number;
  phase: Boss3PhaseId;
  kind: Boss3WaveKind;
  /** Player lane read once at spawn. Never changes after this point. */
  lane: number;
  lanes: number[];
  x: number;
  w: number;
  h: number;
  /** Leading (bottom) edge y in world units. */
  leadY: number;
  speed: number;
  warning: number;
  spawnAt: number;
  impactAt: number;
  scheduled: number;
  clean: boolean;
  resolved: boolean;
  hitLogged: boolean;
  /** True once the orb left the marked lock lane; no re-aim and no late catch. */
  evaded: boolean;
  lanesCovered: 1 | 2;
  /** Lane outline span for lock waves (world units). */
  lockLeft: number;
  lockRight: number;
  blockSide: 'left' | 'right' | null;
  blockX: number;
  blockWidth: number;
  gapX: number;
  gapWidth: number;
  outline: '#FFD36B' | '#35F2FF';
}

export interface Boss3LogEntry {
  t: number;
  event: string;
  [key: string]: number | string | boolean | null | undefined | number[];
}

export interface Boss3Info {
  active: boolean;
  pips: number;
  phase: Boss3PhaseId;
  phaseIndex: number;
  phasePips: number;
  totalPips: number;
  pipsPerPhase: number;
  wavesSpawned: number;
  wavesCleared: number;
  finished: boolean;
  clearing: boolean;
  coreAlpha: number;
  nextWaveAt: number | null;
  nextWave: number | null;
  remainingWarning: number | null;
  hazards: number;
  arena: Boss3ArenaId;
  log: Boss3LogEntry[];
}

export interface Boss3SaveKeys {
  intro: 'nd.boss3Intro';
  best: 'nd.boss3Best';
}

/** The ONLY two storage keys for BOSS 03. No mid-fight state is saved. */
export const BOSS3_SAVE_KEYS: Boss3SaveKeys = Object.freeze({
  intro: 'nd.boss3Intro',
  best: 'nd.boss3Best',
});

export function boss3IntroSeen(): boolean {
  return readBool(BOSS3_SAVE_KEYS.intro, false);
}

/** Mark the intro as played once. Returns true only on the first call. */
export function markBoss3IntroSeen(): boolean {
  if (boss3IntroSeen()) return false;
  writeBool(BOSS3_SAVE_KEYS.intro, true);
  return true;
}

export function readBoss3IntroSeen(): boolean {
  return boss3IntroSeen();
}

export function readBoss3Best(): number {
  const raw = Math.floor(readNumber(BOSS3_SAVE_KEYS.best, 0));
  return Math.max(0, Math.min(BOSS3.totalPips, raw));
}

/** Best cleared pip count only rises; values clamp to 0..36. */
export function recordBoss3Best(pips: number): number {
  const safe = Math.max(0, Math.min(BOSS3.totalPips, Math.floor(Number.isFinite(pips) ? pips : 0)));
  const best = Math.max(readBoss3Best(), safe);
  writeNumber(BOSS3_SAVE_KEYS.best, best);
  return best;
}

export function boss3ArenaFor(viewportWidth: number): Boss3Arena {
  return viewportWidth >= 680 ? BOSS3_ARENAS.ipad : BOSS3_ARENAS.phone;
}

export function boss3Phase(phase: Boss3PhaseId | number): Boss3PhaseDef {
  return BOSS3_PHASES[Math.max(0, Math.min(2, Math.floor(phase) - 1))];
}

export function boss3PhaseForWave(wave: number): Boss3PhaseId {
  if (wave <= 12) return 1;
  if (wave <= 24) return 2;
  return 3;
}

function resolveArena(arena: Boss3ArenaId | Boss3Arena): Boss3Arena {
  return typeof arena === 'string' ? BOSS3_ARENAS[arena] : arena;
}

export function boss3ContentOffset(arena: Boss3ArenaId | Boss3Arena = 'phone', worldW = 1000): number {
  return (worldW - resolveArena(arena).contentW) / 2;
}

/** Lane grid cell width: lanes fill the content field edge to edge. */
export function boss3LaneCell(arena: Boss3ArenaId | Boss3Arena = 'phone'): number {
  const a = resolveArena(arena);
  return a.contentW / a.lanes;
}

export function boss3LaneBounds(
  lane: number,
  arena: Boss3ArenaId | Boss3Arena = 'phone',
  worldW = 1000,
): { left: number; right: number; centre: number } {
  const a = resolveArena(arena);
  const l = Math.max(1, Math.min(a.lanes, Math.floor(lane)));
  const cell = a.contentW / a.lanes;
  const offset = boss3ContentOffset(a, worldW);
  const left = offset + (l - 1) * cell;
  return { left, right: left + cell, centre: left + cell / 2 };
}

/** Read the player's lane once from their world x. */
export function boss3LaneForX(x: number, arena: Boss3ArenaId | Boss3Arena = 'phone', worldW = 1000): number {
  const a = resolveArena(arena);
  const cell = a.contentW / a.lanes;
  const offset = boss3ContentOffset(a, worldW);
  const raw = Math.floor((x - offset) / cell) + 1;
  return Math.max(1, Math.min(a.lanes, raw));
}

/** Player's lane plus the neighbour toward the field centre (fixed at mark time). */
export function boss3LockLanes(
  lane: number,
  arena: Boss3ArenaId | Boss3Arena = 'phone',
): number[] {
  const a = resolveArena(arena);
  const l = Math.max(1, Math.min(a.lanes, Math.floor(lane)));
  const centreLane = Math.floor((a.lanes + 1) / 2);
  if (l < centreLane) return [l, l + 1];
  if (l > centreLane) return [l - 1, l];
  return [l, Math.min(a.lanes, l + 1)];
}

export function boss3LaneSpan(
  lanes: readonly number[],
  arena: Boss3ArenaId | Boss3Arena = 'phone',
  worldW = 1000,
): { left: number; right: number; width: number; centre: number; lanes: number[] } {
  const a = resolveArena(arena);
  const sorted = [...new Set(lanes.map((l) => Math.max(1, Math.min(a.lanes, Math.floor(l)))))].sort((x, y) => x - y);
  const first = boss3LaneBounds(sorted[0] ?? 1, a, worldW);
  const last = boss3LaneBounds(sorted[sorted.length - 1] ?? 1, a, worldW);
  return {
    lanes: sorted,
    left: first.left,
    right: last.right,
    width: last.right - first.left,
    centre: (first.left + last.right) / 2,
  };
}

export function boss3LockCentre(
  lanes: readonly number[],
  arena: Boss3ArenaId | Boss3Arena = 'phone',
  worldW = 1000,
): number {
  return boss3LaneSpan(lanes, arena, worldW).centre;
}

export interface Boss3GateGeometry {
  blockX: number;
  blockWidth: number;
  gapX: number;
  gapWidth: number;
  gapCentre: number;
}

/** One block flush to one side, leaving the gate gap (>= floor) on the other side. */
export function boss3GateGeometry(
  blockSide: 'left' | 'right',
  arena: Boss3ArenaId | Boss3Arena = 'phone',
  worldW = 1000,
): Boss3GateGeometry {
  const a = resolveArena(arena);
  const offset = boss3ContentOffset(a, worldW);
  const gapWidth = Math.max(a.gapFloor, a.gateGap);
  const blockWidth = Math.max(0, a.contentW - gapWidth);
  if (blockSide === 'left') {
    return {
      blockX: offset,
      blockWidth,
      gapX: offset + blockWidth,
      gapWidth,
      gapCentre: offset + blockWidth + gapWidth / 2,
    };
  }
  return {
    blockX: offset + gapWidth,
    blockWidth,
    gapX: offset,
    gapWidth,
    gapCentre: offset + gapWidth / 2,
  };
}

/** Free span left by a phase hazard, never below the arena floor. */
export function boss3FreeSpan(
  phase: Boss3PhaseId | number,
  arena: Boss3ArenaId | Boss3Arena = 'phone',
  kind: Boss3WaveKind = 'lock',
): number {
  const a = resolveArena(arena);
  if (kind === 'gate') return Math.max(a.gapFloor, a.gateGap);
  const p = boss3Phase(phase);
  return Math.max(a.gapFloor, a.contentW - p.width);
}

export function boss3PillarWidth(phase: Boss3PhaseId | number): number {
  return boss3Phase(phase).width;
}

/**
 * Deterministic fixed schedule. Every run gets the same phase order, warnings,
 * speeds and gate sides. Lock lanes are read once by the engine at spawn.
 */
export function boss3Schedule(arena: Boss3ArenaId | Boss3Arena = 'phone'): Boss3Schedule {
  const a = resolveArena(arena);
  const waves: Boss3WaveDef[] = [];
  let cursor = 0;
  let gateIndex = 0;
  let lastWaveAt = 0;
  let lastImpactAt = 0;

  for (let wave = 1; wave <= BOSS3.waves; wave++) {
    const phase = boss3PhaseForWave(wave);
    const p = boss3Phase(phase);
    const isPhase3 = phase === 3;
    // P3 alternates lock, gate, lock, gate: waves 25, 27, ... lock; 26, 28, ... gate.
    const kind: Boss3WaveKind = isPhase3 && (wave - 25) % 2 === 1 ? 'gate' : 'lock';
    const spawnGap = wave === 1 ? 0 : p.gap;
    cursor = wave === 1 ? BOSS3.startDelay : cursor + spawnGap;
    const warning = kind === 'gate' ? BOSS3.gateWarning : p.warning;
    const speed = kind === 'gate' ? p.speed : p.speed;
    const gateGap = kind === 'gate' ? Math.max(a.gapFloor, a.gateGap) : 0;
    const width = kind === 'gate' ? Math.max(0, a.contentW - gateGap) : p.width;
    const blockSide: 'left' | 'right' | null =
      kind === 'gate' ? (gateIndex % 2 === 0 ? 'left' : 'right') : null;
    const gateNo = kind === 'gate' ? gateIndex : null;
    if (kind === 'gate') gateIndex++;
    const impactAt = cursor + warning;
    waves.push({
      wave,
      phase,
      kind,
      gap: spawnGap,
      time: cursor,
      speed,
      warning,
      impactAt,
      width,
      gapWidth: gateGap,
      height: a.hazardHeight,
      lanesCovered: kind === 'gate' ? 1 : p.lanesCovered,
      gateIndex: gateNo,
      blockSide,
    });
    lastWaveAt = cursor;
    lastImpactAt = impactAt;
  }

  return {
    arena: a.id,
    waves,
    lastWaveAt,
    lastImpactAt,
    clearAt: lastImpactAt + BOSS3.safePause + BOSS3.fadeSeconds,
  };
}

/** Expected total time from level start to the clear event. */
export function boss3ExpectedDuration(arena: Boss3ArenaId | Boss3Arena = 'phone'): number {
  return boss3Schedule(arena).clearAt;
}
