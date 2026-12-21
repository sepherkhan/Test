/**
 * Game simulation: player, obstacles, pickups, collisions, difficulty and effects.
 * No DOM access and no rendering here — the engine only mutates its own state.
 */

import { COMBO, DIFFICULTY, FEEL, JUICE, PICKUP, PLAYER, POWER, SCORING, SHIELD, TUNING, WORLD_HEIGHT, comboTier } from './config';
import { JUICE_PALETTE, JUICE_PASS, confettiCount, hitStopMs, isRedHue, type ConfettiKind, type HitStopKind } from './juice';
import {
  BOSS3,
  BOSS3_ARENAS,
  boss3ArenaFor,
  boss3ContentOffset,
  boss3GateGeometry,
  boss3LaneForX,
  boss3LaneSpan,
  boss3LockLanes,
  boss3Schedule,
  type Boss3Arena,
  type Boss3ArenaId,
  type Boss3Hazard,
  type Boss3Info,
  type Boss3LogEntry,
  type Boss3Schedule,
  type Boss3WaveDef,
} from './boss3';
import {
  BOSS5,
  BOSS5_PHASES,
  boss5BeatIntervalFor,
  boss5BeatKind,
  boss5GapCentre,
  boss5GapCentrePhone,
  boss5NextBeatAt,
  boss5VolleySide,
  boss5WallSlot,
  type Boss5BeatKind,
  type Boss5Info,
  type Boss5LogEntry,
  type Boss5Orb,
  type Boss5Side,
} from './boss5';
import {
  CAMPAIGN_SCORING,
  FAIR_GAP_FLOOR_PX,
  FIELD_WIDTH,
  LATE_BLOCK_WIDTHS,
  LATE_LANE_CENTRES,
  LATE_LEVEL_START,
  type GauntletDef,
  type GauntletSpawn,
  type LevelCode,
  type LevelDef,
  type MechanicCode,
} from './levels';
import {
  BOSS4,
  boss4Schedule,
  type Boss4GateDef,
  type Boss4GateLogEntry,
  type Boss4Info,
  type Boss4Schedule,
} from './boss4';
import { circleHitsRect, clamp, rand, smoothFactor, TAU } from './math';
import { halfwayBossSpawnTime } from './halfwayPractice';
import { dailyChallengeSpeedFor, mulberry32 } from './dailyChallenge';
import { MECH, MechSystem } from './mechanics';
import { ParticleSystem } from './particles';
import {
  INFINITE_HANDOVER_CAP,
  INFINITE_OPENING_END,
  INFINITE_OPENING_START,
  Spawner,
  deepMechanicActive,
  deepTierFor,
  infiniteMultiplierFor,
  infiniteSpeedFor,
  levelFor,
  levelInfo,
  openingIntervalAt,
  speedFor,
} from './spawner';
import { modifierForTime } from './infinitePatterns';
import { getSkin, type SkinDef } from './skins';
import type {
  ComboTrailNode,
  ControlState,
  Floater,
  GameEvent,
  JuiceGlow,
  Obstacle,
  Pickup,
  ParticleShape,
  PickupKind,
  PlayerView,
  PowerKind,
  PowerSlot,
  PowerToken,
  StarPop,
} from './types';

type BoxTrailWord = NonNullable<SkinDef['box']>['trail'];

function shiftBoss3ScheduleForStart(schedule: Boss3Schedule, startTime: number): Boss3Schedule {
  const first = schedule.waves[0]?.time ?? schedule.lastWaveAt;
  const spawnAt = halfwayBossSpawnTime(startTime, first);
  const delta = spawnAt - first;
  if (delta === 0) return schedule;
  return {
    ...schedule,
    waves: schedule.waves.map((wave) => ({
      ...wave,
      time: wave.time + delta,
      impactAt: wave.impactAt + delta,
    })),
    lastWaveAt: schedule.lastWaveAt + delta,
    lastImpactAt: schedule.lastImpactAt + delta,
    clearAt: schedule.clearAt + delta,
  };
}

function shiftBoss4ScheduleForStart(schedule: Boss4Schedule, startTime: number): Boss4Schedule {
  const first = schedule.gates[0]?.time ?? schedule.lastGateAt;
  const spawnAt = halfwayBossSpawnTime(startTime, first);
  const delta = spawnAt - first;
  if (delta === 0) return schedule;
  const sweepers = schedule.sweepers.map((sweeper) => ({
    ...sweeper,
    spawnTime: sweeper.spawnTime + delta,
    expiresAt: sweeper.expiresAt + delta,
  }));
  const sweeperById = new Map(sweepers.map((sweeper) => [sweeper.id, sweeper]));
  return {
    gates: schedule.gates.map((gate) => ({ ...gate, time: gate.time + delta })),
    groups: schedule.groups.map((group) => ({
      ...group,
      startTime: group.startTime + delta,
      sweeper: group.sweeper ? (sweeperById.get(group.sweeper.id) ?? group.sweeper) : null,
    })),
    sweepers,
    lastGateAt: schedule.lastGateAt + delta,
    lastGateExitAt: schedule.lastGateExitAt + delta,
    clearAt: schedule.clearAt + delta,
  };
}

interface Boss3RunState {
  schedule: Boss3Schedule;
  arena: Boss3Arena;
  arenaId: Boss3ArenaId;
  nextWave: number;
  wavesCleared: number;
  pips: number;
  clearing: boolean;
  clearStart: number;
  fadeLogged: boolean;
  finished: boolean;
  active: boolean;
  coreAlpha: number;
  planeY: number;
}

export interface SpawnLogEntry {
  time: number;
  kind: 'OPENING' | 'LATE' | 'EXTRA';
  type: 'SOLO' | 'PAIR' | 'LASER' | 'WALL';
  level?: number;
  lanes?: number[];
  freeLane?: number;
  freeLanes?: number[];
  side?: 'left' | 'right';
  safeLane?: number;
}

export interface Boss4SweeperRuntime {
  id: number;
  phase: number;
  group: number;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  speed: number;
  side: 'left' | 'right';
  minX: number;
  maxX: number;
  gapCentre: number;
  gapWidth: number;
  spawnTime: number;
  expiresAt: number;
}

/** Three campaign lanes shared by the late-level set and the Infinite opening. */
export const OPENING_LANES = [80, 500, 920] as const;
export const LATE_LANES = LATE_LANE_CENTRES;

/** Ordered SOLO / PAIR / LASER cycle per late level. */
const LATE_CYCLES: Readonly<Record<number, readonly ('S' | 'P' | 'L')[]>> = {
  61: ['S', 'S', 'S', 'S', 'S', 'S', 'L', 'P', 'S', 'L'],
  62: ['P', 'L', 'S', 'P', 'L', 'S', 'S', 'S', 'S', 'S'],
  63: ['S', 'S', 'L', 'S', 'S', 'L', 'S', 'S', 'L', 'S'],
  64: ['S', 'S', 'L', 'S', 'S', 'L', 'S', 'P', 'S', 'L'],
  65: ['S', 'S', 'L', 'S', 'S', 'L', 'S', 'P', 'S', 'L'],
  66: ['S', 'S', 'L', 'P', 'S', 'L', 'P', 'S', 'L', 'S'],
  67: ['S', 'S', 'L', 'P', 'S', 'L', 'P', 'S', 'L', 'S'],
  68: ['L', 'S', 'S', 'S', 'L', 'P', 'S', 'L', 'S', 'L'],
  69: ['L', 'S', 'S', 'S', 'L', 'P', 'S', 'L', 'S', 'L'],
  70: [
    'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S',
    'L', 'P', 'L', 'L', 'P', 'L', 'L', 'P', 'L', 'L', 'L', 'L', 'L',
  ],
};

/** Trail words map to the existing particle shapes. Counts stay small and capped. */
const BOX_TRAIL_FX: Record<
  BoxTrailWord,
  { shape: ParticleShape; count: number; size: number; alpha: number; biasX?: number; biasY?: number }
> = {
  none: { shape: 'dot', count: 0, size: 0, alpha: 0 },
  dots: { shape: 'dot', count: 1, size: 2.2, alpha: 0.7 },
  fuzz: { shape: 'dot', count: 2, size: 3.4, alpha: 0.55 },
  thread: { shape: 'spark', count: 1, size: 2.2, alpha: 0.7 },
  dust: { shape: 'dot', count: 1, size: 1.8, alpha: 0.5 },
  crumbs: { shape: 'shard', count: 1, size: 2.6, alpha: 0.8 },
  glint: { shape: 'sparkle', count: 1, size: 3.2, alpha: 0.9 },
  bubbles: { shape: 'ring', count: 1, size: 2.8, alpha: 0.6 },
  drips: { shape: 'dot', count: 1, size: 2.4, alpha: 0.7, biasY: 80 },
  steam: { shape: 'dot', count: 1, size: 3.6, alpha: 0.35, biasY: -30 },
  wobble: { shape: 'dot', count: 1, size: 2.8, alpha: 0.65 },
  flutter: { shape: 'confetti', count: 1, size: 2.4, alpha: 0.8 },
  pixel: { shape: 'shard', count: 1, size: 2.8, alpha: 0.9 },
  spark: { shape: 'spark', count: 1, size: 2.4, alpha: 0.9 },
  snow: { shape: 'dot', count: 1, size: 2.6, alpha: 0.7, biasY: 40 },
  comet: { shape: 'spark', count: 2, size: 2.8, alpha: 0.8 },
  stars: { shape: 'sparkle', count: 1, size: 3.4, alpha: 0.9 },
  smoke: { shape: 'dot', count: 1, size: 4.2, alpha: 0.3, biasY: -20 },
  ribbon: { shape: 'spark', count: 2, size: 2.2, alpha: 0.7 },
  aurora: { shape: 'dot', count: 2, size: 3.2, alpha: 0.55 },
  flames: { shape: 'dot', count: 2, size: 3.2, alpha: 0.8, biasY: -50 },
  embers: { shape: 'sparkle', count: 1, size: 2.4, alpha: 0.85, biasY: -30 },
  bolts: { shape: 'spark', count: 1, size: 2.6, alpha: 0.9 },
  drops: { shape: 'dot', count: 1, size: 2.2, alpha: 0.7, biasY: 70 },
  feathers: { shape: 'confetti', count: 1, size: 2.8, alpha: 0.7, biasY: 30 },
};

export interface EngineOptions {
  onEvent?: (event: GameEvent) => void;
  reducedMotion?: boolean;
}

export interface WorldLayout {
  width: number;
  height: number;
  /** Distance of the player's centre from the bottom edge, in world units. */
  bottomOffset: number;
}

/** Hard cap on floating labels, so a busy run cannot grow the list without limit. */
const MAX_FLOATERS = 24;

const GOLD = ['255,197,61', '255,214,102', '255,243,196'];
const POWER_SLOTS: readonly PowerSlot[] = ['slow', 'ghost', 'magnet', 'double'];
const POWER_COLORS: Record<PowerKind, string> = {
  slow: '139,233,255',
  ghost: '184,136,255',
  magnet: '255,159,67',
  double: '168,255,96',
  aegis: '45,226,166',
  bomb: '255,90,54',
};
const POWER_ENTRIES = Object.entries(POWER.weights) as Array<[PowerKind, number]>;

export interface EngineJuiceSnapshot {
  freezeMs: number;
  shake: number;
  shakeMs: number;
  shakePeak: number;
  combo: number;
  comboTier: number;
  comboTierColor: string;
  comboIdleMs: number;
  trail: { x: number; y: number; alpha: number }[];
  starPops: { x: number; y: number; startAbove: number; rise: number; life: number; maxLife: number; text: string }[];
  glows: { kind: 'local' | 'screen'; x: number; y: number; rgb: string; peak: number; upMs: number; downMs: number; opacity: number }[];
  rings: { x: number; y: number; r: number; grow: number; life: number; maxLife: number; width: number; rgb: string }[];
  shards: number;
  sparks: number;
  particles: number;
  density: number;
  maxScreenGlow: number;
  flash: number;
  flashRgb: string;
  confetti: number;
  confettiMax: number;
  lastConfetti: { kind: ConfettiKind; count: number } | null;
  lastHitStop: { kind: HitStopKind; ms: number } | null;
  bombEvents: number;
  lastRing: { kind: string; r0: number; r1: number; life: number; width: number; rgb: string; static: boolean } | null;
  lastSparks: { kind: string; count: number; rgb: string } | null;
  lastGlow: { kind: string; peak: number; upMs: number; downMs: number; rgb: string } | null;
  lastShake: { amount: number; ms: number } | null;
  lastIcon: { kind: string } | null;
  lastFreeze: number | null;
}

/** Weighted pick for the next power token. */
function pickPowerKind(rng: () => number = Math.random): PowerKind {
  let total = 0;
  for (const [, weight] of POWER_ENTRIES) total += weight;
  let roll = rng() * total;
  for (const [kind, weight] of POWER_ENTRIES) {
    roll -= weight;
    if (roll <= 0) return kind;
  }
  return 'slow';
}
const CODE_WEIGHTS: Record<LevelCode, number> = {
  SG: 18, PR: 16, WG: 10, FS: 7, CO: 6, ST: 5, DG: 6, DR: 5, DS: 5, CC: 5,
  MG: 9, BN: 8, LS: 5, SP: 8, GT: 0, CG: 8, HM: 6, FN: 4, MF: 5, SZ: 4,
};

function weightedCode(codes: readonly LevelCode[], L?: LevelDef): LevelCode {
  const weights = codes.map((c) => CODE_WEIGHTS[c] ?? 1);
  const applyShare = (code: LevelCode, share: number | undefined) => {
    if (share === undefined || share <= 0 || share >= 1) return;
    const idx = codes.indexOf(code);
    if (idx < 0 || codes.length < 2) return;
    const others = weights.reduce((sum, w, i) => (i === idx ? sum : sum + w), 0);
    if (others > 0) weights[idx] = (share / (1 - share)) * others;
  };
  // Difficulty-audit levels (L58 laser 35%, L60 laser 45% / pair 8%).
  const shareEntries: Array<[LevelCode, number]> = [];
  if (L?.laserShare !== undefined && L.laserShare > 0 && L.laserShare < 1) shareEntries.push(['LS', L.laserShare]);
  if (L?.pairShare !== undefined && L.pairShare > 0 && L.pairShare < 1) shareEntries.push(['PR', L.pairShare]);
  const present = shareEntries.filter(([code]) => codes.includes(code));
  if (present.length === 2) {
    const totalShare = present[0][1] + present[1][1];
    const rest = 1 - totalShare;
    if (rest > 0) {
      const idxs = new Set(present.map(([code]) => codes.indexOf(code)));
      const others = weights.reduce((sum, w, i) => (idxs.has(i) ? sum : sum + w), 0);
      for (const [code, share] of present) weights[codes.indexOf(code)] = (share / rest) * others;
    }
  } else {
    applyShare('LS', L?.laserShare);
    applyShare('PR', L?.pairShare);
  }
  let total = 0;
  for (const w of weights) total += w;
  let roll = Math.random() * total;
  for (let i = 0; i < codes.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return codes[i];
  }
  return codes[codes.length - 1];
}


export class GameEngine {
  readonly particles = new ParticleSystem();
  readonly obstacles: Obstacle[] = [];
  readonly pickups: Pickup[] = [];
  readonly floaters: Floater[] = [];
  readonly starPops: StarPop[] = [];
  readonly glows: JuiceGlow[] = [];
  readonly comboTrail: ComboTrailNode[] = [];

  world = { width: 750, height: WORLD_HEIGHT };
  player: PlayerView & { radius: number } = {
    x: 375,
    y: 850,
    radius: PLAYER.radius,
    vx: 0,
    tilt: 0,
    pulse: 0,
    alive: true,
  };

  time = 0;
  score = 0;
  level = 1;
  shieldTime = 0;
  /** Extra shield charges left after the active shield timer ends (0 or 1). */
  shieldCharges = 0;
  mode: 'running' | 'dying' | 'won' = 'running';
  /** Infinite or campaign run. */
  runMode: 'infinite' | 'campaign' = 'infinite';
  /** Active campaign level definition (null in Infinite). */
  campaign: LevelDef | null = null;
  /** Steady field: campaign speed stays at the level's start speed. */
  steady = false;
  private slowHold = false;
  readonly mechs = new MechSystem();
  /** Last banner text (LASER INCOMING, FAN INCOMING, ...). */
  banner = '';
  /** Spawns recorded for the deterministic bot and free-span audits. */
  readonly spawnLog: SpawnLogEntry[] = [];
  /** BOSS 03 wave/hit/clear event log. */
  readonly boss3Log: Boss3LogEntry[] = [];
  /** Live BOSS 03 hazards (public for rendering and checks). */
  readonly boss3Hazards: Boss3Hazard[] = [];
  /** BOSS 04 gate/sweeper/clear event log. */
  readonly boss4Log: Boss4GateLogEntry[] = [];
  /** Live BOSS 04 P3 sweepers (public for rendering and checks). */
  readonly boss4Sweepers: Boss4SweeperRuntime[] = [];

  /** Run counters used for sparks and the debug snapshot. */
  smashes = 0;
  nearMisses = 0;
  /** Live solo-run hazards that left the field without hitting the player. */
  dodges = 0;
  milestones = 0;
  fevers = 0;
  nextMilestone: number = JUICE.milestoneEvery;
  /** Seconds of the 2x score fever window left (0 = no fever). */
  feverTime = 0;
  /** Invulnerability left after a shield smash. */
  graceTime = 0;
  /** Mechanic refs already absorbed by the current shield, so one hit counts once. */
  private shieldAbsorbed = new WeakSet<object>();
  /** Invulnerability left at run start and after resume. */
  mercyTime = 0;
  /** Active power-up timers in seconds (0 = off). Bomb and Aegis are instant and never stored. */
  powers: Record<PowerSlot, number> = { slow: 0, ghost: 0, magnet: 0, double: 0 };
  /** Seconds before the other protective power may start. */
  protectLock = 0;
  /** Hazards passed through during the current Ghost activation (one count per hazard). */
  ghostPasses = 0;
  private ghostTouched = new Set<number>();
  private ghostMechTouched = new Set<number>();
  /** Combo presentation count, reset on an unshielded hit or 4 s idle. */
  combo = 0;
  /** Wave 3: hazards that passed the bottom while the orb was alive and running. */
  hazardsDodged = 0;
  /** Wave 3: highest combo reached in this run. */
  maxCombo = 0;
  lastNearMissTime = -99;
  private lastComboTime = -99;
  private readonly trailSamples: { x: number; y: number }[] = Array.from({ length: 24 }, () => ({ x: 0, y: 0 }));
  private trailHead = 0;
  private trailCount = 0;
  /** Remaining simulation-only freeze in seconds (max 60 ms). */
  freezeTime = 0;
  private shakeLeft = 0;
  private shakeTotal = 0;
  private shakePeak = 0;
  private fxClock = 0;
  private glowTimes: number[] = [];
  bombEvents = 0;
  lastRing: EngineJuiceSnapshot['lastRing'] = null;
  lastSparks: EngineJuiceSnapshot['lastSparks'] = null;
  lastGlow: EngineJuiceSnapshot['lastGlow'] = null;
  lastShake: EngineJuiceSnapshot['lastShake'] = null;
  lastIcon: EngineJuiceSnapshot['lastIcon'] = null;
  lastFreeze: number | null = null;
  lastConfetti: EngineJuiceSnapshot['lastConfetti'] = null;
  lastHitStop: EngineJuiceSnapshot['lastHitStop'] = null;
  /** Power tokens on the field (never more than one). */
  readonly powerTokens: PowerToken[] = [];
  private invulnerable = false;

  // Campaign director state.
  private campaignSecond = 0;
  private starsTimer = 0;
  private streamQueue: Array<{ at: number; x: number; vx: number; speed: number }> = [];
  private prevGapCentre = 500;
  private lastMGAt = -99;
  private lastFanAt = -99;
  private fnUsed = 0;
  private mfUsed = 0;
  private szUsed = 0;
  private altGapMech: 'MG' | 'CG' = 'MG';
  private gauntletRun: {
    def: GauntletDef;
    start: number;
    fired: boolean[];
    wave: number;
    active: boolean;
    done: boolean;
    cleared: boolean;
    warned: boolean;
  } | null = null;
  private boss3Run: Boss3RunState | null = null;
  private boss3NextId = 1;
  private boss4Run: {
    schedule: Boss4Schedule;
    gates: Map<number, { def: Boss4GateDef; clean: boolean; hitLogged: boolean }>;
    nextGate: number;
    nextSweeper: number;
    wavesCleared: number;
    pips: number;
    clearing: boolean;
    clearStart: number;
    fadeLogged: boolean;
    finished: boolean;
    active: boolean;
    coreAlpha: number;
  } | null = null;
  private deepTier = -1;
  private deepMechTimer = 6;
  private nextObstacleId = 1_000_000;
  private infiniteOpening = true;
  /** Daily Challenge: date seed active until cleared; never mixed with normal runs. */
  private dailySeed: number | null = null;
  private dailyMode = false;
  /** Separate seeded stream for pickups/timers so the hazard plan stays frame-independent. */
  private dailyRng: () => number = Math.random;
  private openingSpawns = 0;
  private openingNextAt = INFINITE_OPENING_START;
  private lateCursor = 0;
  private lateLaneFreeAt = [-99, -99, -99];
  private lateLaneBlockedAt = [-99, -99, -99];
  private lateLaneShieldUntil = [-99, -99, -99];
  private lateLastPairFree = 0;
  private lateLasersSincePair = 0;
  private lateLaserSide: 'left' | 'right' = 'right';
  private lateLaserAt = -99;
  private lateOuterCursor = 0;
  private lateStairCursor = 0;
  private lateExtraWall = false;

  /** Screen shake magnitude in world units. */
  shake = 0;
  /** Flash strength 0..1 and its colour as "r, g, b". Kept very subtle. */
  flash = 0;
  flashRgb = JUICE_PASS.flash.rgb;

  /** Timestamps of recent near misses, used to open a fever. */
  private nearMissTimes: number[] = [];
  private powerTimer: number = POWER.firstDelay;
  private nextPowerId = 1;
  private playerVx = 0;
  private bottomOffset: number = PLAYER.restOffset;
  private spawner = new Spawner();
  private spawnTimer = 0;
  private bonusTimer = 0;
  /** Extra star cadence for the STAR SHOWER / TWIN STARS modifiers (Infinite only). */
  private patternStarTimer = 0;
  private shieldTimer = 0;
  private trailTimer = 0;
  private nextPickupId = 1;
  private skin: SkinDef = getSkin(null);
  private onEvent: (event: GameEvent) => void;
  private reducedMotion = false;
  private softerEffects = false;
  private calm = false;
  private softer = false;
  private lowFx = false;
  /** Hit feedback under Calm Play: 1px border tint for 120 ms, static. */
  hitTint = 0;
  /** Reduce Motion level-clear still border cue (never a flash). */
  stillFlash = 0;
  private flashHistory: Record<'hit' | 'flash', number[]> = { hit: [], flash: [] };

  /** BOSS 05 BOUNCE CORE live orbs (read by the renderer and the bot). */
  readonly boss5Orbs: Boss5Orb[] = [];
  /** Full BOSS 05 timing log for the coder checks. */
  readonly boss5Log: Boss5LogEntry[] = [];
  private nextBossOrbId = 1;
  private nextBossVolleyId = 1;
  private boss5: {
    phase: number;
    beat: number;
    attempt: number;
    pips: number;
    phasePips: number;
    activeKind: Boss5BeatKind | null;
    activeBeat: number;
    activeAttempt: number;
    activeClean: boolean;
    activeWallId: number;
    activeVolleyId: number;
    activeSpawnAt: number;
    volleyTotal: number;
    volleyLaunched: number;
    volleyExited: number;
    launchQueue: Array<{ at: number; vx: number; vy: number; volleyId: number; beat: number; phase: number }>;
    nextBeatAt: number;
    inPause: boolean;
    lastPipAt: number;
    lastPipKind: Boss5BeatKind | null;
    finSide: Boss5Side | null;
    finished: boolean;
  } | null = null;

  constructor(options: EngineOptions = {}) {
    this.onEvent = options.onEvent ?? (() => undefined);
    this.reducedMotion = options.reducedMotion ?? false;
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    if (value) {
      this.freezeTime = 0;
      this.glows.length = 0;
      this.comboTrail.length = 0;
      this.flash = 0;
      this.resetTrailSamples();
    }
  }

  private resetTrailSamples(): void {
    this.trailHead = 0;
    this.trailCount = 0;
  }

  /** Calm play: cut particle density and bright bursts. */
  setSofterEffects(value: boolean): void {
    this.softerEffects = Boolean(value);
    this.softer = Boolean(value);
  }

  /** Calm Play master and Softer effects. Calm hard-gates bursts, pulses, shake and flash. */
  setCalm(calm: boolean, softer = false): void {
    const wasCalm = this.calm;
    this.calm = Boolean(calm);
    this.softer = Boolean(softer);
    this.softerEffects = Boolean(calm || softer);
    this.particles.setCalm(this.calm);
    if (this.calm) {
      this.freezeTime = 0;
      this.glows.length = 0;
      this.comboTrail.length = 0;
      this.resetTrailSamples();
      this.refillTrailSamples();
      this.shake = 0;
      this.shakeTotal = 0;
      this.shakeLeft = 0;
      this.flash = 0;
    } else if (wasCalm || this.trailSamples.length !== 24) {
      // Calm Play off restores a valid 24-sample trail ring so a live combo can play on safely.
      this.refillTrailSamples();
      this.resetTrailSamples();
    }
  }

  /** Fill the fixed 24-sample trail ring with the current player position. */
  private refillTrailSamples(): void {
    if (this.trailSamples.length !== 24) {
      this.trailSamples.length = 0;
      for (let i = 0; i < 24; i++) this.trailSamples.push({ x: this.player.x, y: this.player.y });
      return;
    }
    for (const sample of this.trailSamples) {
      sample.x = this.player.x;
      sample.y = this.player.y;
    }
  }

  get calmActive(): boolean {
    return this.calm;
  }

  get calmPlay(): boolean {
    return this.calm;
  }

  get softerActive(): boolean {
    return this.softer;
  }

  get lowFxActive(): boolean {
    return this.lowFx;
  }

  /** Low-end visual effects only: caps particles and turns glow and trail off. Simulation stays the same. */
  setLowFx(value: boolean): void {
    this.lowFx = Boolean(value);
    this.particles.setLowFx(this.lowFx);
    if (this.lowFx) {
      this.glows.length = 0;
      this.comboTrail.length = 0;
      this.resetTrailSamples();
    }
  }

  /** Extras (shake, burst, trail, pop) are off with Calm Play or Reduce Motion. */
  private get extrasOff(): boolean {
    return this.reducedMotion || this.calm;
  }

  /** Pause the simulation for a short moment. Ignored with Reduce Motion. */
  freeze(ms: number): void {
    if (this.reducedMotion || this.calm) return;
    const seconds = Math.min(60, Math.max(0, ms)) / 1000;
    if (seconds > this.freezeTime) {
      this.freezeTime = seconds;
      this.lastFreeze = ms;
    }
  }

  /** Drop any remaining freeze (used on pause, reset and state changes). */
  cancelFreeze(): void {
    this.freezeTime = 0;
  }

  /** Timed screen shake. Ignored with Reduce Motion or Calm Play (scaled by the renderer otherwise). */
  shakeWith(amount: number, ms: number): void {
    if (this.extrasOff) return;
    this.shakePeak = amount;
    this.shake = amount;
    this.shakeLeft = ms / 1000;
    this.shakeTotal = this.shakeLeft;
    this.lastShake = { amount, ms };
  }

  /** Q1 hit-stop: freeze the existing simulation time step for 45-70 ms. Never a DOM timer. */
  hitStop(kind: HitStopKind = 'death', requested?: number): void {
    if (this.extrasOff) return;
    this.freeze(hitStopMs(kind, requested));
    if (this.freezeTime > 0) this.lastHitStop = { kind, ms: Math.round(this.freezeTime * 1000) };
  }

  /** Cap hit and boss/edge flashes at 3 per rolling second, or 1 with Reduce Motion or Calm Play. */
  private allowFlash(kind: 'hit' | 'flash'): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const recent = this.flashHistory[kind].filter((t) => now - t < 1000);
    const cap = this.reducedMotion || this.calm ? 1 : 3;
    if (recent.length >= cap) {
      this.flashHistory[kind] = recent;
      return false;
    }
    recent.push(now);
    this.flashHistory[kind] = recent;
    return true;
  }

  /** Read-only accessibility snapshot for browser checks. */
  a11yFlashSnapshot(): { hitLastSecond: number; edgeLastSecond: number; hitTint: number; stillFlash: number } {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const count = (arr: number[]): number => arr.filter((t) => now - t < 1000).length;
    return {
      hitLastSecond: count(this.flashHistory.hit),
      edgeLastSecond: count(this.flashHistory.flash),
      hitTint: this.hitTint,
      stillFlash: this.stillFlash,
    };
  }

  /** Q1 playfield-edge flash (level clear). Skipped with Calm Play; Reduce Motion gets a still border cue. */
  flashEdge(amount = JUICE_PASS.flash.clear, rgb = JUICE_PASS.flash.rgb): void {
    if (isRedHue(rgb)) return;
    if (this.reducedMotion) {
      if (!this.allowFlash('flash')) return;
      this.stillFlash = Math.max(this.stillFlash, 0.35);
      return;
    }
    if (this.extrasOff) return;
    if (!this.allowFlash('flash')) return;
    this.flash = Math.max(0, Math.min(1, Number.isFinite(amount) ? amount : JUICE_PASS.flash.clear));
    this.flashRgb = rgb;
  }

  /** Q1 canvas confetti burst (new best, level clear, achievement unlock). */
  confettiBurst(kind: ConfettiKind): void {
    if (this.extrasOff) return;
    const requested = confettiCount(kind);
    if (requested <= 0) return;
    const W = this.world.width || 750;
    const H = this.world.height || WORLD_HEIGHT;
    this.particles.emit({
      count: requested,
      x: W / 2,
      y: H * 0.32,
      speedMin: 140,
      speedMax: 430,
      lifeMin: 0.62,
      lifeMax: JUICE_PASS.confetti.maxLife,
      sizeMin: 6,
      sizeMax: 11,
      colors: JUICE_PASS.confetti.palette,
      shape: 'confetti',
      drag: 1.5,
      gravity: 480,
      rotSpeed: 10,
      alpha: 0.95,
      offset: 24,
    });
    this.lastConfetti = { kind, count: requested };
  }

  /** Q1 level-clear canvas flash + confetti. */
  levelClearFx(): void {
    this.flashEdge();
    this.confettiBurst('clear');
  }

  /** Update transient canvas FX (confetti, flash, shake) while a result card is on screen. */
  updateOverlay(dt: number): void {
    this.updateVisuals(dt);
  }

  /** +1 combo for a star, near miss, pickup, shield block or bomb. */
  private bumpCombo(): void {
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.lastComboTime = this.time;
  }

  /** One-shot glow: ease in, then ease out, capped at 0.18 and never pulsing. */
  private addGlow(kind: 'local' | 'screen', x: number, y: number, rgb: string, peakRaw: number, upMs: number, downMs: number): void {
    if (this.reducedMotion || this.calm || this.lowFx) return;
    let write = 0;
    for (let i = 0; i < this.glowTimes.length; i++) {
      if (this.fxClock - this.glowTimes[i] <= 1) this.glowTimes[write++] = this.glowTimes[i];
    }
    this.glowTimes.length = write;
    if (kind === 'screen') {
      if (this.glowTimes.length >= FEEL.maxScreenGlowsPerSecond) return;
      this.glowTimes.push(this.fxClock);
    }
    const peak = Math.min(FEEL.maxScreenGlow, Math.max(0, peakRaw)) * (this.softerEffects ? 0.5 : 1);
    if (this.glows.length >= 8) this.glows.shift();
    this.glows.push({ kind, x, y, rgb, peak, up: upMs / 1000, down: downMs / 1000, age: 0 });
    this.lastGlow = { kind, peak, upMs, downMs, rgb };
  }

  private glowOpacity(g: JuiceGlow): number {
    if (g.age <= 0) return 0;
    if (g.age < g.up) {
      const t = clamp(g.age / Math.max(0.001, g.up), 0, 1);
      return g.peak * (t * t * (3 - 2 * t));
    }
    const t = clamp((g.age - g.up) / Math.max(0.001, g.down), 0, 1);
    return g.peak * (1 - t * t * (3 - 2 * t));
  }

  private updateGlows(dt: number): void {
    for (let i = this.glows.length - 1; i >= 0; i--) {
      const g = this.glows[i];
      g.age += dt;
      if (g.age >= g.up + g.down) this.glows.splice(i, 1);
    }
  }

  /** Add one rising star score number (capped at 6). */
  private addStarPop(x: number, y: number, text: string): void {
    const id = y - FEEL.starPopStartAbove;
    const life = FEEL.starPopMs / 1000;
    const rise = this.reducedMotion || this.calm ? 0 : FEEL.starPopRise;
    if (this.starPops.length >= FEEL.starPopCap) this.starPops.shift();
    this.starPops.push({
      x,
      y: id,
      startAbove: FEEL.starPopStartAbove,
      rise,
      vy: -rise / life,
      text,
      rgb: '255,211,77',
      size: 34,
      life,
      maxLife: life,
    });
  }

  private updateStarPops(dt: number): void {
    for (let i = this.starPops.length - 1; i >= 0; i--) {
      const s = this.starPops[i];
      s.life -= dt;
      s.y += s.vy * dt;
      if (s.life <= 0) this.starPops.splice(i, 1);
    }
  }

  /** Add a juice ring. With Reduce Motion the ring is a static outline that fades in place. */
  private juiceRing(
    kind: string,
    x: number,
    y: number,
    r0: number,
    r1: number,
    ms: number,
    width: number,
    rgb: string,
    rmMs = ms,
  ): void {
    const isStatic = this.reducedMotion || this.calm;
    if (this.calm && !this.reducedMotion) {
      // Calm Play: one static 6 px ring, 150 ms, no growth. Softer effects drops it to 40% opacity.
      const life = 0.15;
      const alpha = this.softer ? 0.4 : 1;
      this.particles.ring(x, y, r1, 0, life, 6, rgb, alpha);
      this.lastRing = { kind, r0, r1, life, width: 6, rgb, static: true };
      return;
    }
    const life = (isStatic ? rmMs : ms) / 1000;
    if (isStatic) this.particles.ring(x, y, r1, 0, life, width, rgb, this.softer ? 0.4 : 1);
    else this.particles.ring(x, y, r0, (r1 - r0) / life, life, width, rgb, this.softer ? 0.4 : 1);
    this.lastRing = { kind, r0, r1, life, width, rgb, static: isStatic };
  }

  private logSparks(kind: string, count: number, rgb: string): void {
    this.lastSparks = { kind, count, rgb };
  }

  /** Visual-only update: runs during freeze and while the orb is dying. */
  private updateVisuals(dt: number): void {
    this.fxClock += dt;
    // Keep the QA particle budget trim in gauntlet phases.
    const gauntletPhase = Boolean(this.gauntletRun && this.gauntletRun.active && !this.gauntletRun.done);
    this.particles.setDensity(this.softerEffects ? 0.35 : gauntletPhase ? 0.7 : 1);
    this.particles.update(dt);
    this.updateFloaters(dt);
    this.updateStarPops(dt);
    this.updateGlows(dt);
    if (this.shakeTotal > 0) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt);
      if (this.shakeLeft <= 0) {
        this.shake = 0;
        this.shakeTotal = 0;
      } else {
        this.shake = this.shakePeak * (this.shakeLeft / this.shakeTotal);
      }
    } else {
      this.shake *= Math.exp(-9 * dt);
      if (this.shake < 0.05) this.shake = 0;
    }
    this.flash = Math.max(0, this.flash - dt * 4.2);
    if (this.stillFlash > 0) this.stillFlash = Math.max(0, this.stillFlash - dt);
    if (this.hitTint > 0) this.hitTint = Math.max(0, this.hitTint - dt);
    const p = this.player;
    p.pulse *= Math.exp(-7 * dt);
    if (p.pulse < 0.005) p.pulse = 0;

    // Orb trail: 0-6 nodes, newest at 0.22 opacity down to 0.06. Never with Reduce Motion or lowFx.
    if (this.reducedMotion || this.calm || this.lowFx || this.combo <= 0) {
      this.comboTrail.length = 0;
      this.resetTrailSamples();
    } else {
      this.trailHead = (this.trailHead + 1) % 24;
      const newest = this.trailSamples[this.trailHead];
      newest.x = p.x;
      newest.y = p.y;
      if (this.trailCount < 24) this.trailCount++;
      const count = Math.min(COMBO.maxTrailNodes, this.combo);
      for (let i = 0; i < count; i++) {
        const alpha =
          count <= 1
            ? COMBO.trailAlphaNear
            : COMBO.trailAlphaNear - (COMBO.trailAlphaNear - COMBO.trailAlphaFar) * (i / (count - 1));
        const sampleIndex = Math.min(this.trailCount - 1, (i + 1) * 2);
        const sample = this.trailSamples[(this.trailHead - sampleIndex + 24) % 24];
        const x = sample ? sample.x : p.x;
        const y = sample ? sample.y : p.y;
        const node = this.comboTrail[i];
        if (node) {
          node.x = x;
          node.y = y;
          node.alpha = alpha;
        } else {
          this.comboTrail.push({ x, y, alpha });
        }
      }
      this.comboTrail.length = count;
    }
  }

  /** Debug snapshot of the feel layer (deterministic values for checks). */
  get juiceState(): EngineJuiceSnapshot {
    const items = this.particles.items;
    return {
      freezeMs: Math.round(this.freezeTime * 1000),
      shake: Math.round(this.shake * 100) / 100,
      shakeMs: Math.round(this.shakeLeft * 1000),
      shakePeak: this.shakePeak,
      combo: this.combo,
      comboTier: comboTier(this.combo),
      comboTierColor: COMBO.tiers[Math.max(0, comboTier(this.combo) - 1)].color,
      comboIdleMs: this.combo > 0 ? Math.max(0, Math.round((COMBO.idleSeconds - (this.time - Math.max(this.lastComboTime, this.lastNearMissTime))) * 1000)) : 0,
      trail: this.comboTrail.map((n) => ({ x: n.x, y: n.y, alpha: Math.round(n.alpha * 1000) / 1000 })),
      starPops: this.starPops.map((s) => ({ x: s.x, y: s.y, startAbove: s.startAbove, rise: s.rise, life: s.life, maxLife: s.maxLife, text: s.text })),
      glows: this.glows.map((g) => ({ kind: g.kind, x: g.x, y: g.y, rgb: g.rgb, peak: g.peak, upMs: Math.round(g.up * 1000), downMs: Math.round(g.down * 1000), opacity: Math.round(this.glowOpacity(g) * 1000) / 1000 })),
      rings: items.filter((q) => q.shape === 'ring').map((q) => ({ x: q.x, y: q.y, r: q.size, grow: q.grow, life: q.life, maxLife: q.maxLife, width: q.width, rgb: q.rgb })),
      shards: items.filter((q) => q.shape === 'shard').length,
      sparks: items.filter((q) => q.shape === 'spark' || q.shape === 'dot' || q.shape === 'sparkle').length,
      particles: items.length,
      density: this.particles.density,
      maxScreenGlow: FEEL.maxScreenGlow,
      flash: this.flash,
      flashRgb: this.flashRgb,
      confetti: items.filter((q) => q.shape === 'confetti').length,
      confettiMax: JUICE_PASS.confetti.max,
      lastConfetti: this.lastConfetti ? { ...this.lastConfetti } : null,
      lastHitStop: this.lastHitStop ? { ...this.lastHitStop } : null,
      bombEvents: this.bombEvents,
      lastRing: this.lastRing ? { ...this.lastRing } : null,
      lastSparks: this.lastSparks ? { ...this.lastSparks } : null,
      lastGlow: this.lastGlow ? { ...this.lastGlow } : null,
      lastShake: this.lastShake ? { ...this.lastShake } : null,
      lastIcon: this.lastIcon ? { ...this.lastIcon } : null,
      lastFreeze: this.lastFreeze,
    };
  }

  /** Debug only: clear transient particles and FX logs before one event check. */
  // DEV_TOOLS_START
  debugClearFx(): void {
    this.particles.clear();
    this.floaters.length = 0;
    this.starPops.length = 0;
    this.glows.length = 0;
    this.freezeTime = 0;
    this.shake = 0;
    this.shakeLeft = 0;
    this.shakeTotal = 0;
    this.flash = 0;
    this.lastRing = null;
    this.lastSparks = null;
    this.lastGlow = null;
    this.lastShake = null;
    this.lastIcon = null;
    this.lastFreeze = null;
    this.lastConfetti = null;
    this.lastHitStop = null;
    this.flashRgb = JUICE_PASS.flash.rgb;
  }
  // DEV_TOOLS_END


  /** Debug only: set the combo count for chip/trail checks. */
  // DEV_TOOLS_START
  debugSetCombo(value: number): void {
    this.combo = Math.max(0, Math.min(999, Math.floor(value)));
    this.lastComboTime = this.time;
    this.lastNearMissTime = this.time;
    this.resetTrailSamples();
  }
  // DEV_TOOLS_END


  /** Change the orb look (colours of trail, death burst and spawn flourish). */
  setSkin(skin: SkinDef): void {
    this.skin = skin;
  }

  /** Daily Challenge seed (number = daily mode, null = normal live modes). */
  setDailyChallengeSeed(seed: number | null): void {
    this.dailySeed = seed !== null && Number.isFinite(seed) ? (seed as number) >>> 0 : null;
    this.dailyMode = this.dailySeed !== null;
  }

  /** True while the engine is in a Daily Challenge run. */
  get isDailyChallenge(): boolean {
    return this.dailyMode;
  }

  private rr(min: number, max: number): number {
    return min + this.dailyRng() * (max - min);
  }

  /** Start a fresh run in the given layout (campaignLevel = null starts Infinite). */
  reset(layout: WorldLayout, campaignLevel: LevelDef | null = null, steady = false, startTime = 0): void {
    const start = campaignLevel && Number.isFinite(startTime) && startTime > 0 ? startTime : 0;
    this.world.width = layout.width;
    this.world.height = layout.height;
    this.bottomOffset = layout.bottomOffset;

    this.dailyMode = campaignLevel === null && this.dailySeed !== null;
    this.dailyRng = this.dailyMode
      ? mulberry32((((this.dailySeed as number) ^ 0x9e3779b9) >>> 0))
      : Math.random;
    this.runMode = campaignLevel ? 'campaign' : 'infinite';
    this.campaign = campaignLevel;
    this.steady = Boolean(campaignLevel && steady);
    this.slowHold = false;
    this.mechs.reset(layout.width);
    this.banner = '';
    this.streamQueue = [];
    this.prevGapCentre = layout.width / 2;
    this.campaignSecond = campaignLevel ? Math.floor(start) : 0;
    this.starsTimer = CAMPAIGN_SCORING.starInterval;
    this.lastMGAt = -99;
    this.lastFanAt = -99;
    this.fnUsed = 0;
    this.mfUsed = 0;
    this.szUsed = 0;
    this.altGapMech = 'MG';
    this.deepTier = -1;
    this.deepMechTimer = 6;
    this.nextObstacleId = 1_000_000;
    this.spawnLog.length = 0;
    this.infiniteOpening = campaignLevel === null && !this.dailyMode;
    this.openingSpawns = 0;
    this.openingNextAt = INFINITE_OPENING_START;
    this.lateCursor = 0;
    this.lateLaneFreeAt = [-99, -99, -99];
    this.lateLaneBlockedAt = [-99, -99, -99];
    this.lateLaneShieldUntil = [-99, -99, -99];
    this.lateLastPairFree = 0;
    this.lateLasersSincePair = 0;
    this.lateLaserSide = 'right';
    this.lateLaserAt = -99;
    this.lateOuterCursor = 0;
    this.lateStairCursor = 0;
    this.lateExtraWall = campaignLevel?.id === 70 && start >= 45;
    this.gauntletRun = null;
    if (campaignLevel?.gauntlet) {
      const def = campaignLevel.gauntlet;
      this.gauntletRun = {
        def,
        start: halfwayBossSpawnTime(start, def.start(campaignLevel.target)),
        fired: def.entries.map(() => false),
        wave: 0,
        active: false,
        done: false,
        cleared: false,
        warned: false,
      };
    }

    // BOSS 03 LOCK CORE uses its own deterministic 36-wave schedule.
    this.boss3Log.length = 0;
    this.boss3Hazards.length = 0;
    this.boss3NextId = 1;
    this.boss3Run = null;
    if (campaignLevel?.boss3) {
      const hasViewport =
        typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth > 0;
      const arena = hasViewport ? boss3ArenaFor(window.innerWidth) : BOSS3_ARENAS.phone;
      this.boss3Run = {
        schedule: shiftBoss3ScheduleForStart(boss3Schedule(arena), start),
        arena,
        arenaId: arena.id,
        nextWave: 0,
        wavesCleared: 0,
        pips: 0,
        clearing: false,
        clearStart: 0,
        fadeLogged: false,
        finished: false,
        active: true,
        coreAlpha: 1,
        planeY: layout.height - layout.bottomOffset,
      };
    }

    // BOSS 05 BOUNCE CORE: fresh 48-pip run, no random spawns.
    this.boss5 = null;
    this.boss5Orbs.length = 0;
    this.boss5Log.length = 0;
    this.nextBossOrbId = 1;
    this.nextBossVolleyId = 1;
    if (campaignLevel?.boss5) {
      this.boss5 = {
        phase: 0,
        beat: 0,
        attempt: 1,
        pips: 0,
        phasePips: 0,
        activeKind: null,
        activeBeat: 0,
        activeAttempt: 0,
        activeClean: true,
        activeWallId: 0,
        activeVolleyId: 0,
        activeSpawnAt: 0,
        volleyTotal: 0,
        volleyLaunched: 0,
        volleyExited: 0,
        launchQueue: [],
        nextBeatAt: halfwayBossSpawnTime(start, 0),
        inPause: false,
        lastPipAt: -99,
        lastPipKind: null,
        finSide: null,
        finished: false,
      };
    }
    // BOSS 04 ECHO CORE uses its own fixed gate schedule instead of random spawns.
    this.boss4Log.length = 0;
    this.boss4Sweepers.length = 0;
    this.boss4Run = null;
    if (campaignLevel?.boss4) {
      const schedule = shiftBoss4ScheduleForStart(
        boss4Schedule('phone', layout.width, layout.height),
        start,
      );
      this.boss4Run = {
        schedule,
        gates: new Map(),
        nextGate: 0,
        nextSweeper: 0,
        wavesCleared: 0,
        pips: 0,
        clearing: false,
        clearStart: 0,
        fadeLogged: false,
        finished: false,
        active: true,
        coreAlpha: 1,
      };
    }

    this.obstacles.length = 0;
    this.pickups.length = 0;
    this.floaters.length = 0;
    this.starPops.length = 0;
    this.glows.length = 0;
    this.comboTrail.length = 0;
    this.resetTrailSamples();
    this.particles.clear();
    this.freezeTime = 0;
    this.shakeLeft = 0;
    this.shakeTotal = 0;
    this.shakePeak = 0;
    this.glowTimes = [];
    this.lastRing = null;
    this.lastSparks = null;
    this.lastGlow = null;
    this.lastShake = null;
    this.lastIcon = null;
    this.lastFreeze = null;
    this.lastConfetti = null;
    this.lastHitStop = null;
    this.spawner.reset(this.dailyMode ? this.dailySeed : null);

    this.time = start;
    this.score = 0;
    this.bombEvents = 0;
    this.level = campaignLevel ? campaignLevel.id : 1;
    this.shieldTime = 0;
    this.shieldCharges = 0;
    this.mode = 'running';
    this.invulnerable = false;
    this.shake = 0;
    this.flash = 0;
    this.stillFlash = 0;
    this.hitTint = 0;
    this.playerVx = 0;
    this.nextPickupId = 1;

    this.smashes = 0;
    this.nearMisses = 0;
    this.dodges = 0;
    this.milestones = 0;
    this.fevers = 0;
    this.nextMilestone = JUICE.milestoneEvery;
    this.feverTime = 0;
    this.graceTime = 0;
    this.shieldAbsorbed = new WeakSet<object>();
    this.mercyTime = PLAYER.mercy;
    this.nearMissTimes = [];
    this.powers = { slow: 0, ghost: 0, magnet: 0, double: 0 };
    this.ghostPasses = 0;
    this.ghostTouched.clear();
    this.ghostMechTouched.clear();
    this.protectLock = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hazardsDodged = 0;
    this.lastNearMissTime = -99;
    this.lastComboTime = -99;
    this.powerTokens.length = 0;
    this.powerTimer = campaignLevel ? CAMPAIGN_SCORING.tokenFirst : POWER.firstDelay;
    this.nextPowerId = 1;

    this.spawnTimer = campaignLevel ? (campaignLevel.opening && start === 0 ? 1.5 : 0.8) : INFINITE_OPENING_START;
    this.bonusTimer = campaignLevel ? CAMPAIGN_SCORING.starInterval : TUNING.firstBonusDelay;
    this.patternStarTimer = 0;
    this.shieldTimer = TUNING.firstShieldDelay;
    this.trailTimer = 0;

    const p = this.player;
    p.x = layout.width / 2;
    p.y = layout.height - layout.bottomOffset;
    p.vx = 0;
    p.tilt = 0;
    p.pulse = 0;
    p.alive = true;

    // Spawn flourish in the skin's trail colours (skipped with reduced motion or Calm Play).
    if (this.reducedMotion || this.calm) return;
    const trail = this.skin.trail;
    this.particles.ring(p.x, p.y, p.radius * 0.8, 300, 0.36, 7, trail[1]);
    this.particles.emit({
      count: 18,
      x: p.x,
      y: p.y,
      speedMin: 70,
      speedMax: 280,
      lifeMin: 0.2,
      lifeMax: 0.38,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: trail,
      drag: 2.6,
    });
  }

  /** Near misses counted inside the fever window (debug and tests). */
  get recentNearMissCount(): number {
    return this.nearMissTimes.length;
  }

  /** Short invulnerability after a resume, so the player is never hit on the first frame. */
  grantMercy(): void {
    this.mercyTime = Math.max(this.mercyTime, PLAYER.mercy);
  }

  /**
   * Resume the same run from the death point after a paid revive. Score, time,
   * level and campaign progress stay. Nearby hazards are removed and mercy is
   * granted so the first frame after the countdown is safe.
   */
  revive(): boolean {
    if (this.mode !== 'dying') return false;
    this.mode = 'running';
    this.player.alive = true;
    this.grantMercy();
    this.freezeTime = 0;
    this.shake = 0;
    this.shakeLeft = 0;
    this.shakeTotal = 0;
    this.shakePeak = 0;
    this.flash = 0;
    const p = this.player;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (Math.abs(o.x - p.x) < o.w / 2 + p.radius + 90 && Math.abs(o.y - p.y) < o.h / 2 + p.radius + 140) {
        this.obstacles.splice(i, 1);
      }
    }
    return true;
  }

  /** Update the playfield after a resize or rotation, keeping everything on screen. */
  resize(width: number, height: number, bottomOffset: number): void {
    const oldWidth = this.world.width;
    const ratio = oldWidth > 0 ? width / oldWidth : 1;
    this.world.width = width;
    this.world.height = height;
    this.bottomOffset = bottomOffset;
    this.player.y = height - bottomOffset;
    if (ratio !== 1) {
      this.player.x *= ratio;
      for (const o of this.obstacles) o.x *= ratio;
      for (const q of this.pickups) q.x *= ratio;
      for (const f of this.floaters) f.x *= ratio;
    }
  }

  update(dt: number, control: ControlState): void {
    this.updateVisuals(dt);
    // Freeze pauses the simulation only; particles, glows, shake and UI keep animating.
    if (this.freezeTime > 0) {
      this.freezeTime = Math.max(0, this.freezeTime - dt);
      return;
    }
    const p = this.player;

    if (this.mode === 'dying') {
      // Let hazards drift on while the explosion plays out.
      for (const o of this.obstacles) {
        o.y += o.vy * dt;
        o.phase += dt;
      }
      this.movePickups(dt);
      return;
    }

    const W = this.world.width;
    const H = this.world.height;
    this.slowHold = Boolean(control.holdSlow);
    this.time += dt;

    // Campaign: score per full second alive, then win on the target time.
    // BOSS 05, BOSS 04 and BOSS 03 have no timer: they win on their own boss end state.
    if (this.campaign) {
      this.updateCampaignScore();
      if (!this.campaign.boss5 && !this.campaign.boss4 && !this.campaign.boss3 && this.time >= this.campaign.target) {
        this.time = this.campaign.target;
        this.win();
        return;
      }
    }

    // Fever countdown. It always ends on its own.
    if (this.feverTime > 0) {
      this.feverTime -= dt;
      if (this.feverTime < 0) this.feverTime = 0;
    }
    if (this.graceTime > 0) {
      this.graceTime -= dt;
      if (this.graceTime < 0) this.graceTime = 0;
    }
    if (this.mercyTime > 0) {
      this.mercyTime -= dt;
      if (this.mercyTime < 0) this.mercyTime = 0;
    }

    // Power-up timers. A protective power locks the other one out for 2 s when it ends.
    for (const kind of POWER_SLOTS) {
      if (this.powers[kind] <= 0) continue;
      this.powers[kind] -= dt;
      if (this.powers[kind] <= 0) {
        this.powers[kind] = 0;
        if (kind === 'slow' || kind === 'ghost') this.protectLock = POWER.lockSeconds;
        this.onEvent({ type: 'power-end', kind });
      }
    }
    if (this.protectLock > 0) {
      this.protectLock -= dt;
      if (this.protectLock < 0) this.protectLock = 0;
    }
    // The combo resets after 4 s without a star, near miss, pickup, shield block or bomb.
    const comboRef = Math.max(this.lastComboTime, this.lastNearMissTime);
    if (this.combo > 0 && this.time - comboRef > COMBO.idleSeconds) this.combo = 0;

    // Infinite stage and multiplier (DEEP REDLINE adds +0.05 every 30 s after 240 s).
    if (!this.campaign) {
      const nextLevel = levelFor(this.time);
      if (nextLevel !== this.level) {
        this.level = nextLevel;
        const info = levelInfo(nextLevel);
        const mult = infiniteMultiplierFor(this.time);
        if (nextLevel >= 7) this.deepTier = deepTierFor(this.time);
        this.levelFx(info.name, mult);
        this.onEvent({ type: 'levelup', level: nextLevel, name: info.name, multiplier: mult });
      } else if (this.time >= DIFFICULTY.deepStart) {
        const tier = deepTierFor(this.time);
        if (tier !== this.deepTier) {
          this.deepTier = tier;
          const mult = infiniteMultiplierFor(this.time);
          this.levelFx('DEEP REDLINE', mult);
          this.onEvent({ type: 'levelup', level: 7, name: 'DEEP REDLINE', multiplier: mult });
        }
      }
      // Continuous survival score (doubled during a fever).
      this.score += (SCORING.baseRate + SCORING.ratePerLevel * (this.level - 1)) * dt * this.scoreMultiplier();
      this.checkMilestones();
    }

    // Shield countdown.
    if (this.shieldTime > 0) {
      this.shieldTime -= dt;
      if (this.shieldTime <= 0) {
        this.shieldTime = 0;
        if (this.shieldCharges > 0) {
          // Aegis second charge starts as soon as the first shield ends.
          this.shieldCharges--;
          this.shieldTime = SHIELD.duration;
          this.graceTime = Math.max(this.graceTime, PLAYER.smashGrace);
        } else {
          this.shieldExpiredFx();
          this.onEvent({ type: 'shield-end' });
        }
      }
    }

    // Player steering: one target, no inertia. BOSS 03 keeps the orb inside its lane arena.
    const arena3 = this.campaign?.boss3 ? this.boss3Run?.arena : null;
    const minX = arena3 ? boss3ContentOffset(arena3, W) + p.radius : p.radius + PLAYER.sidePadding;
    const maxX = arena3
      ? boss3ContentOffset(arena3, W) + arena3.contentW - p.radius
      : W - p.radius - PLAYER.sidePadding;
    const prevX = p.x;
    const speedScale =
      typeof control.speedScale === 'number' && Number.isFinite(control.speedScale)
        ? clamp(control.speedScale, 0.5, 1.5)
        : 1;
    if (control.dragTargetX !== null) {
      const target = clamp(control.dragTargetX, minX, maxX);
      if (control.snap) {
        // Grab, big jump or fast finger: land exactly on the target this frame.
        p.x = target;
      } else {
        // The speed slider scales drag-follow too, so 50% and 150% both feel right.
        p.x += (target - p.x) * (1 - Math.exp(-PLAYER.dragFollow * speedScale * dt));
      }
    } else if (control.axis !== 0) {
      // Keys and pads steer at 900 units/s; the settings slider scales input speed only.
      p.x += control.axis * PLAYER.padSpeed * speedScale * dt;
    }
    p.x = clamp(p.x, minX, maxX);
    const instantVx = (p.x - prevX) / Math.max(dt, 0.0001);
    this.playerVx += (instantVx - this.playerVx) * smoothFactor(14, dt);
    p.vx = this.playerVx;
    p.tilt = clamp(this.playerVx / 950, -1, 1);
    p.y = H - this.bottomOffset;

    // Engine trail.
    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer += PLAYER.trailInterval;
      this.emitTrail();
    }

    // Spawn hazards.
    if (this.campaign) {
      this.updateCampaignSpawns(dt, W);
    } else {
      if (this.infiniteOpening) {
        if (this.time >= INFINITE_OPENING_END) {
          // Handover at 30 s: E becomes 7. Keep the existing spawner and carry the
          // remaining opening timer across, capped at 0.85 s (no burst, no long gap).
          this.infiniteOpening = false;
          this.spawnTimer = Math.max(
            0.0001,
            Math.min(INFINITE_HANDOVER_CAP, this.openingNextAt - this.time) - dt,
          );
        } else if (this.openingSpawns < 30 && this.time + 1e-9 >= this.openingNextAt) {
          const scheduledAt = this.openingNextAt;
          this.spawnOpeningGroup(W);
          this.openingSpawns++;
          this.openingNextAt = scheduledAt + openingIntervalAt(scheduledAt);
          this.spawnTimer = Math.max(0.0001, this.openingNextAt - this.time);
        }
      } else {
        this.spawnTimer -= dt;
      }
      if (!this.infiniteOpening && this.spawnTimer <= 0) {
        const speed = this.dailyMode ? dailyChallengeSpeedFor(this.time) : infiniteSpeedFor(this.time);
        const result = this.spawner.next({
          width: W,
          height: H,
          time: this.time,
          level: this.level,
          speed,
          playerX: p.x,
          playerY: p.y,
          existing: this.obstacles,
          daily: this.dailyMode,
          rng: () => this.dailyRng(),
        });
        const room = DIFFICULTY.maxHazards - this.obstacles.length;
        if (result.hazards.length > 0 && result.hazards.length <= room) {
          for (const o of result.hazards) this.obstacles.push(o);
          this.spawnTimer = result.interval;
        } else {
          this.spawnTimer = 0.16;
        }
      }

      // Power tokens: one at a time, first at 12 s, then every 20 to 26 s.
      this.powerTimer -= dt;
      if (this.powerTimer <= 0) {
        if (this.powerTokens.length === 0) {
          this.spawnPowerToken();
          this.powerTimer = this.rr(POWER.gapMin, POWER.gapMax);
        } else {
          this.powerTimer = 1;
        }
      }

      // Pickup schedule.
      this.bonusTimer -= dt;
      if (this.bonusTimer <= 0) {
        this.bonusTimer = this.rr(TUNING.bonusGapMin, TUNING.bonusGapMax);
        if (!this.pickups.some((q) => q.kind === 'bonus')) this.spawnPickup('bonus');
      }
      // STAR SHOWER / TWIN STARS add stars only; star pickup value is unchanged.
      // Daily Challenge has no modifier cycle at all.
      if (!this.dailyMode) this.updateInfiniteStarModifier(dt);
      this.shieldTimer -= dt;
      if (this.shieldTimer <= 0) {
        this.shieldTimer = this.rr(TUNING.shieldGapMin, TUNING.shieldGapMax);
        if (!this.pickups.some((q) => q.kind === 'shield')) this.spawnPickup('shield');
      }

      // DEEP REDLINE mechanics join after 240 s in this order: BN, LS, SP, HM, FN, MF, SZ.
      if (!this.dailyMode) this.updateDeepMechanics(dt, W);
    }

    this.mechs.update(dt, {
      playerX: p.x,
      playerY: p.y,
      slow: this.powers.slow > 0 ? POWER.slowFactor : 1,
      onBanner: (text) => this.emitBanner(text),
      reducedMotion: this.reducedMotion,
    });
    this.updateBoss5(dt);
    if (this.boss5?.finished) return;
    if (this.boss4Run?.active) this.updateBoss4Tick(dt);
    if (this.boss3Run?.active) this.updateBoss3Tick(dt);
    if (this.mode !== 'running') return;
    this.moveObstacles(dt);
    this.movePickups(dt);
    this.cull();
    this.collide();
    if (this.player.alive) this.checkNearMisses();
  }

  /** Pass D star modifiers: extra stars only, normal star value, same in calm/RM. */
  private updateInfiniteStarModifier(dt: number): void {
    const mode = modifierForTime(this.time).stars;
    if (mode === 'normal') {
      this.patternStarTimer = 0;
      return;
    }
    this.patternStarTimer -= dt;
    if (this.patternStarTimer > 0) return;
    const bonusCount = this.pickups.filter((q) => q.kind === 'bonus').length;
    if (mode === 'shower') {
      this.patternStarTimer = 0.85;
      if (bonusCount < 4) this.spawnPickup('bonus');
    } else {
      this.patternStarTimer = 1.6;
      const add = Math.min(2, Math.max(0, 4 - bonusCount));
      for (let i = 0; i < add; i++) this.spawnPickup('bonus');
    }
  }

  /** Campaign uses m(L); Infinite adds Deep Redline tiers. Double Points and fever multiply the score. */
  private scoreMultiplier(): number {
    if (this.campaign) {
      const double = this.powers.double > 0 ? POWER.doubleMultiplier : 1;
      return this.campaign.multiplier * double;
    }
    const level = infiniteMultiplierFor(this.time);
    const double = this.powers.double > 0 ? POWER.doubleMultiplier : 1;
    const fever = this.feverTime > 0 ? JUICE.feverMultiplier : 1;
    return level * double * fever;
  }

  /** Level-up: a 0.35 s ring flash on the orb plus the level label. No spawn pause. */
  private levelFx(name: string, multiplier: number): void {
    const p = this.player;
    this.addFloater(
      this.world.width / 2,
      this.world.height * 0.34,
      `L${this.level} ${name} x${multiplier.toFixed(1)}`,
      40,
      '167,139,250',
      JUICE.levelFlash,
      -10,
    );
    if (this.reducedMotion || this.calm) return;
    this.particles.ring(p.x, p.y, p.radius * 0.9, 260, JUICE.levelFlash, 6, '167,139,250');
  }

  /** Add score and fire a milestone for every 500-point mark that was crossed. */
  private addScore(points: number): void {
    this.score += points;
    this.checkMilestones();
  }

  /** Debug only: add base points through the normal multiplier path. */
  // DEV_TOOLS_START
  debugGain(base: number): void {
    this.addScore(base * this.scoreMultiplier());
  }
  // DEV_TOOLS_END


  /** Debug only: freeze the score and end the run now (tests the death-time commit). */
  // DEV_TOOLS_START
  debugKill(scoreRaw: number): void {
    if (this.mode !== 'running') return;
    this.score = Math.max(0, Number.isFinite(scoreRaw) ? Math.floor(scoreRaw) : 0);
    const p = this.player;
    this.dieFrom(p.x, p.y, 60, 60);
  }
  // DEV_TOOLS_END


  /** Debug only: toggle a test shield so checks do not end in a death. */
  // DEV_TOOLS_START
  debugGod(): void {
    this.invulnerable = !this.invulnerable;
  }
  // DEV_TOOLS_END


  /** Debug only: drop a star at an offset from the orb (to test Magnet). */
  // DEV_TOOLS_START
  debugStar(dx: number, dy: number): void {
    const p = this.player;
    this.pickups.push({
      id: 99999,
      kind: 'bonus',
      x: clamp(p.x + dx, 30, this.world.width - 30),
      y: clamp(p.y + dy, 30, this.world.height - 80),
      vy: 0,
      radius: 16,
      phase: 0,
    });
  }
  // DEV_TOOLS_END


  /** Debug only: send a block past the orb with a 35 unit gap (to test the combo). */
  // DEV_TOOLS_START
  debugNearMiss(): void {
    const p = this.player;
    this.obstacles.push({
      id: -9998,
      kind: 'block',
      x: p.x + 82,
      y: p.y - 80,
      w: 60,
      h: 60,
      vx: 0,
      vy: 320,
      phase: 0,
    });
  }
  // DEV_TOOLS_END


  /** Debug only: drop a block right on the orb (to test Ghost and shields). */
  // DEV_TOOLS_START
  debugBlockOnOrb(): void {
    const p = this.player;
    this.obstacles.push({ id: this.nextObstacleId--, kind: 'block', x: p.x, y: p.y, w: 90, h: 60, vx: 0, vy: 0, phase: 0 });
  }
  // DEV_TOOLS_END


  /** Debug only: force one mechanic to spawn now (campaign and Infinite). */
  // DEV_TOOLS_START
  debugForceMech(code: string): boolean {
    const W = this.world.width;
    const speed = this.campaign ? this.campaign.speed : infiniteSpeedFor(this.time);
    const px = this.player.x;
    switch (code) {
      case 'MG':
        this.mechs.spawnMG(clamp(px, 260, W - 260), this.campaign?.mgGap ?? 240, speed, {
          centre: clamp(px, 260, W - 260),
        });
        return true;
      case 'BN':
        this.mechs.spawnBN(clamp(px + 160, 80, W - 80), speed);
        return true;
      case 'LS':
        this.mechs.spawnLS('left', { warn: MECH.laser.warn, sweep: MECH.laser.crossing });
        this.emitBanner('LASER INCOMING');
        return true;
      case 'SP':
        this.mechs.spawnSP(clamp(px + 160, 140, W - 140), speed);
        return true;
      case 'CG': {
        const fixedCentre = clamp(px, 200, W - 200);
        let closeCentre = fixedCentre + 380;
        if (closeCentre > W - 150) closeCentre = fixedCentre - 380;
        this.mechs.spawnCG(fixedCentre, 280, closeCentre, 260, speed);
        return true;
      }
      case 'HM':
        this.mechs.spawnHM(clamp(px + 220, 60, W - 60), speed);
        return true;
      case 'FN':
        this.mechs.spawnFN(clamp(px, 360, Math.max(361, W - 360)));
        this.emitBanner('FAN INCOMING');
        return true;
      case 'MF': {
        const c = clamp(px, 200, W - 200);
        this.mechs.spawnMF([{ centre: c, width: 240 }], speed, MECH.mirror.preview, MECH.mirror.flipTime);
        this.emitBanner('MIRROR');
        return true;
      }
      case 'SZ':
        this.mechs.spawnSZ(clamp(px < W / 2 ? W - 200 : 200, 120, W - 120), MECH.zone.width);
        this.emitBanner('SPEED ZONE');
        return true;
      default:
        return false;
    }
  }
  // DEV_TOOLS_END


  private checkMilestones(): void {
    while (this.score >= this.nextMilestone) {
      const value = this.nextMilestone;
      this.nextMilestone += JUICE.milestoneEvery;
      this.milestones++;
      this.milestoneFx(value);
      this.onEvent({ type: 'milestone', value });
    }
  }

  /** "500!" text (400 ms) plus 12 short particles (300 ms). The game keeps running. */
  private milestoneFx(value: number): void {
    const cx = this.world.width / 2;
    const cy = this.world.height * 0.4;
    this.addFloater(cx, cy, `${value}!`, JUICE.milestoneTextSize, '255,243,196', JUICE.milestoneTextLife, -12);
    if (this.reducedMotion || this.calm) return;
    this.particles.emit({
      count: JUICE.milestoneParticles,
      x: cx,
      y: cy,
      speedMin: 60,
      speedMax: 280,
      lifeMin: 0.18,
      lifeMax: JUICE.milestoneParticleLife,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: ['255,243,196', '255,214,102', '255,255,255'],
      shape: 'sparkle',
      drag: 2.6,
      alpha: 0.9,
    });
  }

  /** Award a near miss when a hazard slips past with a 25-45 unit gap to the player's hitbox. */
  private checkNearMisses(): void {
    // Campaign scoring is exactly the spec list: no near-miss bonus or fever.
    if (this.campaign) return;
    const p = this.player;
    const hitR = PLAYER.hitRadius;
    for (const o of this.obstacles) {
      if (o.nearMissed) continue;
      // Wait until the hazard's top edge has passed the bottom of the player's hitbox.
      if (o.y - o.h / 2 < p.y + hitR) continue;
      o.nearMissed = true;
      const left = o.x - o.w / 2;
      const right = o.x + o.w / 2;
      let gap = 0;
      if (p.x + hitR < left) gap = left - (p.x + hitR);
      else if (p.x - hitR > right) gap = p.x - hitR - right;
      if (gap < JUICE.nearMissGapMin || gap > JUICE.nearMissGapMax) continue;

      this.nearMisses++;
      this.bumpCombo();
      this.lastNearMissTime = this.time;
      // Ring at the closest midpoint between the orb hitbox and the hazard edge.
      let midX = clamp(p.x, left, right);
      const pr = PLAYER.hitRadius;
      if (p.x + pr < left) midX = (p.x + pr + left) / 2;
      else if (p.x - pr > right) midX = (p.x - pr + right) / 2;
      const midY = p.y;
      const nm = FEEL.nearMiss;
      this.juiceRing('near-miss', midX, midY, nm.r0, nm.r1, nm.ms, nm.width, nm.rgb, nm.rmMs);
      if (!this.reducedMotion) {
        this.particles.emit({
          count: FEEL.nearMissSparks,
          x: midX,
          y: midY,
          speedMin: 40,
          speedMax: 150,
          lifeMin: 0.14,
          lifeMax: 0.24,
          sizeMin: 1.8,
          sizeMax: 3.2,
          colors: ['53,242,255', '165,243,252'],
          shape: 'spark',
          drag: 3.2,
          alpha: 0.95,
        });
        this.logSparks('near-miss', FEEL.nearMissSparks, nm.rgb);
      }
      this.addScore(JUICE.nearMissBonus * this.scoreMultiplier());
      this.onEvent({ type: 'near-miss', combo: this.combo });
      this.registerNearMiss();
    }
  }

  /** 8 near misses inside 12 s open a 4 s 2x score window. */
  private registerNearMiss(): void {
    this.nearMissTimes.push(this.time);
    const cutoff = this.time - JUICE.feverWindow;
    while (this.nearMissTimes.length > 0 && this.nearMissTimes[0] < cutoff) this.nearMissTimes.shift();
    if (this.feverTime > 0) return;
    if (this.nearMissTimes.length < JUICE.feverNearMisses) return;
    this.feverTime = JUICE.feverDuration;
    this.nearMissTimes = [];
    this.fevers++;
    this.addFloater(this.world.width / 2, this.world.height * 0.52, 'FEVER x2', 42, '255,150,214', 0.38, -18);
    this.onEvent({ type: 'fever' });
  }

  // ------------------------------------------------------------------------
  // Campaign director: solo windows, random pool, gauntlets, caps and fairness
  // ------------------------------------------------------------------------

  /** Current gauntlet state (debug + 3-pip HUD). */
  get gauntletInfo(): {
    start: number;
    window: number;
    calm: number;
    wave: number;
    active: boolean;
    done: boolean;
    cleared: boolean;
    fired: number;
    entries: number;
    boss: string | null;
  } | null {
    const g = this.gauntletRun;
    if (!g) return null;
    return {
      start: g.start,
      window: g.def.window,
      calm: g.def.calm,
      wave: g.wave,
      active: g.active,
      done: g.done,
      cleared: g.cleared,
      fired: g.fired.filter(Boolean).length,
      entries: g.def.entries.length,
      boss: g.def.boss ?? null,
    };
  }

  get boss4Pips(): number {
    return this.boss4Run?.pips ?? 0;
  }

  get boss4Info(): Boss4Info {
    const run = this.boss4Run;
    if (!run) {
      return {
        active: false,
        pips: 0,
        phase: 1,
        phaseIndex: 0,
        phasePips: 0,
        totalPips: BOSS4.totalPips,
        pipsPerPhase: BOSS4.pipsPerPhase,
        wavesSpawned: 0,
        wavesCleared: 0,
        finished: false,
        clearing: false,
        coreAlpha: 0,
        nextGateAt: null,
        nextGateWave: null,
        sweepers: 0,
        log: this.boss4Log,
      };
    }
    const phase = run.wavesCleared < 15 ? 1 : run.wavesCleared < 30 ? 2 : 3;
    const next = run.schedule.gates[run.nextGate];
    return {
      active: run.active && !run.finished,
      pips: run.pips,
      phase: phase as 1 | 2 | 3,
      phaseIndex: phase - 1,
      phasePips: Math.max(0, Math.min(15, run.pips - (phase - 1) * 15)),
      totalPips: BOSS4.totalPips,
      pipsPerPhase: BOSS4.pipsPerPhase,
      wavesSpawned: run.nextGate,
      wavesCleared: run.wavesCleared,
      finished: run.finished,
      clearing: run.clearing,
      coreAlpha: run.coreAlpha,
      nextGateAt: next ? next.time : null,
      nextGateWave: next ? next.wave : null,
      sweepers: this.boss4Sweepers.length,
      log: this.boss4Log,
    };
  }

  private emitBanner(text: string): void {
    this.banner = text;
    this.onEvent({ type: 'banner', text });
  }

  private win(): void {
    if (this.mode !== 'running') return;
    this.mode = 'won';
    this.feverTime = 0;
    this.onEvent({ type: 'win' });
    this.levelClearFx();
  }

  private updateCampaignScore(): void {
    const whole = Math.floor(this.time);
    while (this.campaignSecond < whole) {
      this.campaignSecond++;
      this.addScore(CAMPAIGN_SCORING.perSecond * this.scoreMultiplier());
    }
  }

  private availableRoom(): number {
    return DIFFICULTY.maxHazards - this.obstacles.length - this.mechs.hazardCost() - this.streamQueue.length;
  }

  private addCampaignBlock(x: number, speed: number, w = 64, h = 44, vx = 0, free = true): void {
    const o: Obstacle = {
      id: this.nextObstacleId++,
      kind: 'block',
      x: clamp(x, w / 2 + 8, FIELD_WIDTH - w / 2 - 8),
      y: -h / 2 - 24,
      w,
      h,
      vx,
      vy: speed,
      phase: rand(0, TAU),
      free,
    };
    this.obstacles.push(o);
  }

  private freeBlock(x: number, speed: number, w = 64, h = 44, vx = 0): void {
    this.addCampaignBlock(x, speed, w, h, vx, true);
  }

  private pickGapCentre(gap: number, min: number, max: number, L: LevelDef): number {
    const delta = 520 * L.interval;
    const lo = Math.max(gap / 2 + 30, min);
    const hi = Math.min(FIELD_WIDTH - gap / 2 - 30, max);
    const targetRaw = clamp(this.player.x + rand(-100, 100), lo, hi);
    const target = clamp(targetRaw, this.prevGapCentre - delta, this.prevGapCentre + delta);
    const out = clamp(target, lo, hi);
    this.prevGapCentre = out;
    return out;
  }

  private updateStreamQueue(_dt: number, _W: number): void {
    while (this.streamQueue.length > 0 && this.streamQueue[0].at <= this.time) {
      const item = this.streamQueue.shift();
      if (!item) break;
      if (this.obstacles.length + this.mechs.hazardCost() >= DIFFICULTY.maxHazards) continue;
      this.freeBlock(item.x, item.speed, 64, 44, item.vx);
    }
  }

  private spawnPairAt(centre: number, gap: number, speed: number, _gauntlet: boolean): void {
    const w = 88;
    const h = 48;
    const c = clamp(centre, gap / 2 + w + 8, FIELD_WIDTH - gap / 2 - w - 8);
    this.addCampaignBlock(c - gap / 2 - w / 2, speed, w, h, 0, true);
    this.addCampaignBlock(c + gap / 2 + w / 2, speed, w, h, 0, true);
  }

  private spawnCorridor(centre: number, gap: number, blocks: number, speed: number): void {
    const h = 46;
    const y = -h / 2 - 24;
    const left = Math.max(0, centre - gap / 2);
    const right = Math.min(FIELD_WIDTH, centre + gap / 2);
    const leftBlocks = Math.max(1, Math.floor(blocks / 2));
    const rightBlocks = Math.max(1, blocks - leftBlocks);
    const addSide = (from: number, to: number, n: number) => {
      const width = to - from;
      if (width < 20) return;
      const bw = width / n;
      for (let i = 0; i < n; i++) {
        this.obstacles.push({
          id: this.nextObstacleId++,
          kind: 'block',
          x: from + bw * i + bw / 2,
          y,
          w: bw,
          h,
          vx: 0,
          vy: speed,
          phase: rand(0, TAU),
          free: false,
        });
      }
    };
    addSide(0, left, leftBlocks);
    addSide(right, FIELD_WIDTH, rightBlocks);
  }

  private pickZoneX(): number {
    for (let i = 0; i < 10; i++) {
      const x = Math.random() < 0.5 ? rand(160, 340) : rand(660, 840);
      const clearFan = !this.mechs.fans.some((f) => Math.abs(x - f.x) <= MECH.fan.safe + MECH.zone.width / 2);
      if (clearFan) return x;
    }
    return 200;
  }

  private pickFreeX(_L: LevelDef, w: number): number {
    const half = w / 2 + 14;
    const fan = this.mechs.fanAt();
    const z = this.mechs.zones.find((zone) => zone.state === 'active' || zone.state === 'warn') ?? null;
    const l = this.mechs.lasers.find((laser) => laser.state === 'sweep') ?? null;
    let lo = half;
    let hi = FIELD_WIDTH - half;
    if (fan) {
      if (fan.x >= 500) hi = Math.min(hi, fan.x - 360 - half);
      else lo = Math.max(lo, fan.x + 360 + half);
    }
    if (l) {
      if (l.x >= 500) hi = Math.min(hi, l.x - 160 - half);
      else lo = Math.max(lo, l.x + 160 + half);
    }
    if (z) {
      if (z.x > 500) hi = Math.min(hi, z.x - 550 - half + 14);
      else lo = Math.max(lo, z.x + 550 + half - 14);
    }
    if (lo >= hi) {
      lo = half;
      hi = FIELD_WIDTH - half;
    }
    return rand(lo, hi);
  }

  private updateCampaignPickups(dt: number, allowTokens: boolean): void {
    // Gold stars spawn every 2.0 s.
    this.starsTimer -= dt;
    if (this.starsTimer <= 0) {
      this.starsTimer += CAMPAIGN_SCORING.starInterval;
      if (!this.pickups.some((q) => q.kind === 'bonus')) this.spawnPickup('bonus');
    }
    // Shields: first at 13 s, then every 15-22 s.
    this.shieldTimer -= dt;
    if (this.shieldTimer <= 0) {
      this.shieldTimer = rand(TUNING.shieldGapMin, TUNING.shieldGapMax);
      if (!this.pickups.some((q) => q.kind === 'shield')) this.spawnPickup('shield');
    }
    // Power tokens: first at 7 s, then every 11 s, random type. None during a gauntlet.
    if (allowTokens) {
      this.powerTimer -= dt;
      if (this.powerTimer <= 0) {
        if (this.powerTokens.length === 0) {
          this.spawnPowerToken();
          this.powerTimer = CAMPAIGN_SCORING.tokenGap;
        } else {
          this.powerTimer = 0.5;
        }
      }
    }
  }

  /** BOSS 04: spawn fixed gates and P3 sweepers from the deterministic schedule. */
  private updateBoss4Spawns(): void {
    const run = this.boss4Run;
    if (!run || !run.active || run.finished || run.clearing) return;
    const gates = run.schedule.gates;
    while (run.nextGate < gates.length && this.time + 1e-9 >= gates[run.nextGate].time) {
      const def = gates[run.nextGate];
      const wall = this.mechs.spawnWall('WG', [{ centre: def.centre, width: def.gapWidth }], def.speed);
      wall.w = this.world.width;
      wall.h = BOSS4.gateHeightPhone;
      wall.y = BOSS4.spawnY;
      wall.gauntlet = true;
      run.gates.set(wall.id, { def, clean: true, hitLogged: false });
      this.boss4Log.push({
        t: this.time,
        event: 'gate-spawn',
        scheduled: def.time,
        wave: def.wave,
        phase: def.phase,
        group: def.group,
        lane: def.lane,
        centre: def.centre,
        gap: def.gapWidth,
        speed: def.speed,
      });
      run.nextGate++;
    }
    const sweepers = run.schedule.sweepers;
    while (run.nextSweeper < sweepers.length && this.time + 1e-9 >= sweepers[run.nextSweeper].spawnTime) {
      const def = sweepers[run.nextSweeper];
      const x = def.minX === def.maxX ? def.minX : def.side === 'left' ? def.maxX : def.minX;
      const vx = def.side === 'left' ? -def.speed : def.speed;
      this.boss4Sweepers.push({
        id: def.id,
        phase: def.phase,
        group: def.group,
        x,
        y: def.y,
        w: def.w,
        h: def.h,
        vx,
        speed: def.speed,
        side: def.side,
        minX: def.minX,
        maxX: def.maxX,
        gapCentre: def.gapCentre,
        gapWidth: def.gapWidth,
        spawnTime: def.spawnTime,
        expiresAt: def.expiresAt,
      });
      this.boss4Log.push({
        t: this.time,
        event: 'sweeper-spawn',
        scheduled: def.spawnTime,
        phase: def.phase,
        group: def.group,
        side: def.side,
        speed: def.speed,
        x,
        y: def.y,
        minX: def.minX,
        maxX: def.maxX,
        gap: def.gapWidth,
        centre: def.gapCentre,
      });
      run.nextSweeper++;
    }
  }

  /** BOSS 04: move sweepers, score exited gates, run the safe pause and 200 ms core fade. */
  private updateBoss4Tick(dt: number): void {
    const run = this.boss4Run;
    if (!run || !run.active || run.finished) return;
    const H = this.world.height;
    const walls = this.mechs.walls;

    // Crossed the bottom edge this frame: count the wave exactly at exit.
    for (let i = walls.length - 1; i >= 0; i--) {
      const w = walls[i];
      const rec = run.gates.get(w.id);
      if (!rec) continue;
      if (w.y - w.h / 2 >= H - 1e-9) {
        walls.splice(i, 1);
        this.completeBoss4Wave(rec, this.time);
      }
    }
    // Fallback for a wall removed inside MechSystem (large dt).
    const live = new Set(walls.map((w) => w.id));
    for (const [wallId, rec] of Array.from(run.gates.entries())) {
      if (!live.has(wallId)) this.completeBoss4Wave(rec, this.time);
    }

    if (run.clearing) {
      const elapsed = this.time - run.clearStart;
      const fadeElapsed = elapsed - BOSS4.safePause;
      // Reduce Motion and Calm Play cut the core out at fade start; timings stay the same.
      if (fadeElapsed > 0) run.coreAlpha = this.extrasOff ? 0 : Math.max(0, 1 - fadeElapsed / BOSS4.fadeSeconds);
      if (!run.fadeLogged && fadeElapsed >= -1e-9) {
        run.fadeLogged = true;
        this.boss4Log.push({ t: this.time, event: 'core-fade-start', ms: BOSS4.fadeMs });
      }
      if (elapsed >= BOSS4.safePause + BOSS4.fadeSeconds - 1e-9) {
        run.coreAlpha = 0;
        run.finished = true;
        run.active = false;
        this.boss4Log.push({ t: this.time, event: 'boss-clear', pips: run.pips });
        this.win();
      }
      return;
    }

    // Sweepers: 496 px/s side sweep, outside the gap span, removed when their group is done.
    for (let i = this.boss4Sweepers.length - 1; i >= 0; i--) {
      const s = this.boss4Sweepers[i];
      s.x += s.vx * dt;
      if (s.x <= s.minX) {
        s.x = s.minX;
        s.vx = Math.abs(s.vx);
      } else if (s.x >= s.maxX) {
        s.x = s.maxX;
        s.vx = -Math.abs(s.vx);
      }
      if (this.time >= s.expiresAt) {
        this.boss4Log.push({ t: this.time, event: 'sweeper-despawn', phase: s.phase, group: s.group, x: s.x });
        this.boss4Sweepers.splice(i, 1);
      }
    }
  }

  private completeBoss4Wave(rec: { def: Boss4GateDef; clean: boolean; hitLogged: boolean }, t: number): void {
    const run = this.boss4Run;
    if (!run) return;
    // Remove by the gate's map key: find the wall id for this record.
    for (const [wallId, entry] of Array.from(run.gates.entries())) {
      if (entry !== rec) continue;
      run.gates.delete(wallId);
      break;
    }
    run.wavesCleared++;
    if (rec.clean) run.pips++;
    this.boss4Log.push({
      t,
      event: 'gate-exit',
      wave: rec.def.wave,
      phase: rec.def.phase,
      group: rec.def.group,
      clean: rec.clean,
      pip: rec.clean ? 1 : 0,
      pips: run.pips,
    });
    if (run.wavesCleared === 15 || run.wavesCleared === 30) {
      this.boss4Log.push({ t, event: 'phase', phase: run.wavesCleared === 15 ? 2 : 3 });
    }
    if (run.wavesCleared >= BOSS4.waves) {
      run.clearing = true;
      run.clearStart = t;
      for (const s of this.boss4Sweepers) {
        this.boss4Log.push({ t, event: 'sweeper-despawn', phase: s.phase, group: s.group, x: s.x });
      }
      this.boss4Sweepers.length = 0;
      this.boss4Log.push({ t, event: 'safe-pause', pause: BOSS4.safePause });
    }
  }

  private boss4MarkWallHit(ref: unknown): void {
    const run = this.boss4Run;
    if (!run || !run.active || run.finished) return;
    const id = (ref as { id?: number } | null)?.id;
    if (id === undefined) return;
    const rec = run.gates.get(id);
    if (!rec || !rec.clean) return;
    rec.clean = false;
    this.boss4Log.push({
      t: this.time,
      event: 'hit',
      wave: rec.def.wave,
      phase: rec.def.phase,
      group: rec.def.group,
      sweeper: false,
    });
  }

  private boss4MarkGroupHit(group: number): void {
    const run = this.boss4Run;
    if (!run || !run.active || run.finished) return;
    for (const rec of run.gates.values()) {
      if (rec.def.group !== group || rec.def.phase !== 3) continue;
      if (rec.clean) rec.clean = false;
      if (!rec.hitLogged) {
        rec.hitLogged = true;
        this.boss4Log.push({
          t: this.time,
          event: 'hit',
          wave: rec.def.wave,
          phase: rec.def.phase,
          group: rec.def.group,
          sweeper: true,
        });
      }
    }
  }

  get boss3Pips(): number {
    return this.boss3Run?.pips ?? 0;
  }

  get boss3Info(): Boss3Info {
    const run = this.boss3Run;
    if (!run) {
      return {
        active: false,
        pips: 0,
        phase: 1,
        phaseIndex: 0,
        phasePips: 0,
        totalPips: BOSS3.totalPips,
        pipsPerPhase: BOSS3.pipsPerPhase,
        wavesSpawned: 0,
        wavesCleared: 0,
        finished: false,
        clearing: false,
        coreAlpha: 0,
        nextWaveAt: null,
        nextWave: null,
        remainingWarning: null,
        hazards: 0,
        arena: 'phone',
        log: this.boss3Log,
      };
    }
    const phase = run.wavesCleared < 12 ? 1 : run.wavesCleared < 24 ? 2 : 3;
    const next = run.schedule.waves[run.nextWave];
    const activeHazard = this.boss3Hazards.find((h) => !h.resolved);
    return {
      active: run.active && !run.finished,
      pips: run.pips,
      phase: phase as 1 | 2 | 3,
      phaseIndex: phase - 1,
      phasePips: Math.max(0, Math.min(12, run.pips - (phase - 1) * 12)),
      totalPips: BOSS3.totalPips,
      pipsPerPhase: BOSS3.pipsPerPhase,
      wavesSpawned: run.nextWave,
      wavesCleared: run.wavesCleared,
      finished: run.finished,
      clearing: run.clearing,
      coreAlpha: run.coreAlpha,
      nextWaveAt: next ? next.time : null,
      nextWave: next ? next.wave : null,
      remainingWarning: activeHazard ? Math.max(0, activeHazard.impactAt - this.time) : null,
      hazards: this.boss3Hazards.filter((h) => !h.resolved).length,
      arena: run.arenaId,
      log: this.boss3Log,
    };
  }

  /** BOSS 03: spawn waves on the fixed schedule and read the lock lane once. */
  private updateBoss3Spawns(): void {
    const run = this.boss3Run;
    if (!run || !run.active || run.finished || run.clearing) return;
    const W = this.world.width;
    while (run.nextWave < run.schedule.waves.length) {
      const def = run.schedule.waves[run.nextWave];
      if (this.time + 1e-9 < def.time) break;
      this.spawnBoss3Wave(run, def, W);
      run.nextWave++;
    }
  }

  private spawnBoss3Wave(
    run: Boss3RunState,
    def: Boss3WaveDef,
    W: number,
  ): void {
    const spawnAt = this.time;
    const impactAt = spawnAt + def.warning;
    const lane = boss3LaneForX(this.player.x, run.arena, W);
    const lanes = def.kind === 'lock' && def.lanesCovered === 2 ? boss3LockLanes(lane, run.arena) : [lane];
    let blockX = 0;
    let blockWidth = def.width;
    let gapX = 0;
    let gapWidth = 0;
    let lockLeft = 0;
    let lockRight = 0;
    if (def.kind === 'lock') {
      const span = boss3LaneSpan(lanes, run.arena, W);
      blockWidth = def.width;
      blockX = span.centre - blockWidth / 2;
      lockLeft = span.left;
      lockRight = span.right;
    } else {
      const geo = boss3GateGeometry(def.blockSide ?? 'left', run.arena, W);
      blockX = geo.blockX;
      blockWidth = geo.blockWidth;
      gapX = geo.gapX;
      gapWidth = geo.gapWidth;
    }
    const hazard: Boss3Hazard = {
      id: this.boss3NextId++,
      wave: def.wave,
      phase: def.phase,
      kind: def.kind,
      lane,
      lanes: lanes.slice(),
      x: blockX + blockWidth / 2,
      w: blockWidth,
      h: def.height,
      leadY: run.planeY - def.speed * def.warning,
      speed: def.speed,
      warning: def.warning,
      spawnAt,
      impactAt,
      scheduled: def.time,
      clean: true,
      resolved: false,
      hitLogged: false,
      evaded: false,
      lanesCovered: def.lanesCovered,
      lockLeft,
      lockRight,
      blockSide: def.blockSide,
      blockX,
      blockWidth,
      gapX,
      gapWidth,
      outline: def.kind === 'lock' ? BOSS3.markColor : BOSS3.gateColor,
    };
    this.boss3Hazards.push(hazard);
    this.boss3Log.push({
      t: spawnAt,
      event: 'wave-spawn',
      scheduled: def.time,
      wave: def.wave,
      phase: def.phase,
      kind: def.kind,
      lane,
      lanes: lanes.slice(),
      lanesCovered: def.lanesCovered,
      x: hazard.x,
      width: blockWidth,
      gap: gapWidth,
      blockSide: def.blockSide,
      blockX,
      gapX,
      speed: def.speed,
      warning: def.warning,
      impactAt,
    });
  }

  /** BOSS 03: move pillars, resolve the plane crossing, then run safe pause + fade. */
  private updateBoss3Tick(_dt: number): void {
    const run = this.boss3Run;
    if (!run || !run.active || run.finished) return;
    if (run.clearing) {
      const elapsed = this.time - run.clearStart;
      const fadeElapsed = elapsed - BOSS3.safePause;
      // Reduce Motion and Calm Play cut the core out at fade start; timings stay the same.
      if (fadeElapsed > 0) run.coreAlpha = this.extrasOff ? 0 : Math.max(0, 1 - fadeElapsed / BOSS3.fadeSeconds);
      if (!run.fadeLogged && fadeElapsed >= -1e-9) {
        run.fadeLogged = true;
        this.boss3Log.push({ t: this.time, event: 'core-fade-start', ms: BOSS3.fadeMs });
      }
      if (elapsed >= BOSS3.safePause + BOSS3.fadeSeconds - 1e-9) {
        run.coreAlpha = 0;
        run.finished = true;
        run.active = false;
        this.boss3Log.push({ t: this.time, event: 'boss-clear', pips: run.pips });
        this.win();
      }
      return;
    }
    const H = this.world.height;
    const px = this.player.x;
    for (let i = this.boss3Hazards.length - 1; i >= 0; i--) {
      const h = this.boss3Hazards[i];
      const age = this.time - h.spawnAt;
      h.leadY = run.planeY - h.speed * h.warning + h.speed * age;
      if (!h.resolved) {
        // Leaving the marked lane keeps the orb safe even if it steps back later (no second read).
        if (h.kind === 'lock' && !h.evaded && (px < h.lockLeft - 1e-9 || px > h.lockRight + 1e-9)) {
          h.evaded = true;
        }
        if (age + 1e-9 >= h.warning) {
          h.leadY = run.planeY;
          this.resolveBoss3Wave(h, run);
        }
      }
      if (h.leadY - h.h > H + 60) this.boss3Hazards.splice(i, 1);
    }
  }

  private boss3HitsPlayer(h: Boss3Hazard): boolean {
    const p = this.player;
    const hitR = PLAYER.hitRadius;
    const inset = PLAYER.hazardInset;
    const top = h.leadY - h.h;
    return circleHitsRect(
      p.x,
      p.y,
      hitR,
      h.blockX + inset,
      top + inset,
      Math.max(1, h.blockWidth - inset * 2),
      Math.max(1, h.h - inset * 2),
    );
  }

  private resolveBoss3Wave(h: Boss3Hazard, run: Boss3RunState): void {
    h.resolved = true;
    h.leadY = Math.max(h.leadY, run.planeY);
    let clean = true;
    let lethal = false;
    if ((h.kind !== 'lock' || !h.evaded) && this.boss3HitsPlayer(h)) {
      h.hitLogged = true;
      if (!(this.invulnerable || this.powers.ghost > 0 || this.graceTime > 0 || this.mercyTime > 0)) {
        clean = false;
        if (this.shieldTime > 0) {
          if (!this.shieldAbsorbed.has(h)) {
            this.shieldAbsorbed.add(h);
            this.smashes++;
            if (!this.campaign) this.addScore(SCORING.smashPoints * this.scoreMultiplier());
            this.graceTime = PLAYER.smashGrace;
            this.bumpCombo();
            this.smashFx({
              x: h.blockX + h.blockWidth / 2,
              y: h.leadY - h.h / 2,
              w: h.blockWidth,
              h: h.h,
            });
            this.onEvent({ type: 'smash' });
          }
        } else {
          lethal = true;
        }
      }
    }
    h.clean = clean;
    run.wavesCleared++;
    if (clean) run.pips++;
    this.boss3Log.push({
      t: this.time,
      event: 'wave-clear',
      wave: h.wave,
      phase: h.phase,
      kind: h.kind,
      lane: h.lane,
      lanes: h.lanes.slice(),
      x: h.x,
      width: h.w,
      warning: h.warning,
      speed: h.speed,
      impactAt: h.impactAt,
      clean,
      pip: clean ? 1 : 0,
      pips: run.pips,
      hit: !clean,
    });
    if (run.wavesCleared === 12 || run.wavesCleared === 24) {
      this.boss3Log.push({ t: this.time, event: 'phase', phase: run.wavesCleared === 12 ? 2 : 3 });
    }
    if (!clean) {
      this.boss3Log.push({ t: this.time, event: 'hit', wave: h.wave, phase: h.phase, kind: h.kind, lane: h.lane });
    }
    if (run.wavesCleared >= BOSS3.waves) {
      run.clearing = true;
      run.clearStart = this.time;
      this.boss3Log.push({ t: this.time, event: 'safe-pause', pause: BOSS3.safePause });
    }
    if (lethal) this.dieFrom(h.blockX + h.blockWidth / 2, h.leadY, h.blockWidth, h.h);
  }


  private updateCampaignSpawns(dt: number, W: number): void {
    const L = this.campaign;
    if (!L) return;
    if (L.boss3) {
      this.updateBoss3Spawns();
      return;
    }
    // BOSS 05 runs its own fixed beat director and has no pickups or power tokens.
    if (L.boss5) return;
    if (L.boss4) {
      this.updateBoss4Spawns();
      return;
    }
    this.updateStreamQueue(dt, W);

    const g = this.gauntletRun;
    // Long boss telegraph: a 3 s warning banner before a boss gauntlet starts.
    if (g && g.def.boss && !g.warned && !g.active && this.time >= g.start - 3 && this.time < g.start) {
      g.warned = true;
      this.emitBanner('BOSS INCOMING');
    }
    if (g && this.time >= g.start) {
      const rel = this.time - g.start;
      if (!g.active) {
        g.active = true;
        g.warned = true;
        // Clean slate for the scripted waves: random spawns stop and the field is cleared.
        this.obstacles.length = 0;
        this.powerTokens.length = 0;
        this.streamQueue.length = 0;
        this.mechs.clearAll();
        g.wave = 1;
        this.emitBanner(g.def.boss ? `BOSS: ${g.def.boss}` : 'GAUNTLET');
        this.onEvent({ type: 'gauntlet', wave: 1 });
      }
      if (!g.done && rel < g.def.window) {
        for (let i = 0; i < g.def.entries.length; i++) {
          if (g.fired[i]) continue;
          const e = g.def.entries[i];
          const lead = e.code === 'SZ' ? e.warn ?? MECH.zone.warn : 0;
          if (rel >= e.t - lead) {
            g.fired[i] = true;
            this.fireGauntletEntry(e, this.steady ? L.speed : g.def.speed, L);
            if (e.wave > g.wave) {
              g.wave = e.wave;
              this.onEvent({ type: 'gauntlet', wave: g.wave });
            }
          }
        }
      }
      if (!g.done && rel >= g.def.window) {
        g.done = true;
        g.cleared = true;
        this.obstacles.length = 0;
        this.streamQueue.length = 0;
        this.mechs.clearGauntletField();
      }
      this.updateCampaignPickups(dt, false);
      return;
    }

    // Levels 61-100: fixed three-lane gates with SOLO / PAIR / LASER mix.
    if (L.id >= LATE_LEVEL_START) {
      this.updateLateCampaignSpawns(dt, W);
      this.updateCampaignPickups(dt, true);
      return;
    }

    // Level 1 opening: first 10 s one SG every 1.4 s, centred x 350-650 (first one at 1.5 s).
    if (L.opening && this.time < 10) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.availableRoom() >= 1) {
        this.freeBlock(rand(350, 650), L.speed, 64, 44);
        this.spawnTimer = 1.4;
      }
      this.updateCampaignPickups(dt, true);
      return;
    }

    // Solo window for the new mechanic.
    if (L.solo && this.time < L.solo.duration) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const ok = this.spawnSolo(L, L.solo.code);
        this.spawnTimer = ok ? L.interval : 0.18;
      }
      this.updateCampaignPickups(dt, true);
      return;
    }

    // Regular random pool.
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const ok = this.spawnRandom(L);
      this.spawnTimer = ok ? L.interval : 0.16;
    }
    this.updateCampaignPickups(dt, true);
  }

  private fireGauntletEntry(e: GauntletSpawn, speed: number, _L: LevelDef): void {
    switch (e.code) {
      case 'MG':
        this.mechs.spawnMG(e.centre, e.gap, speed, {
          centre: e.centre,
          lateral: e.lateral,
          range: e.range,
          gauntlet: true,
        });
        break;
      case 'PR':
        this.spawnPairAt(e.centre, 280, speed, true);
        break;
      case 'LS':
        this.mechs.spawnLS(e.side, { warn: e.warn, sweep: e.sweep, gauntlet: true });
        this.emitBanner('LASER INCOMING');
        break;
      case 'SG':
        this.freeBlock(e.x, speed);
        break;
      case 'BN':
        this.mechs.spawnBN(e.x, speed, { gauntlet: true });
        break;
      case 'SP':
        this.mechs.spawnSP(e.centre, speed, { gauntlet: true });
        break;
      case 'WG':
        this.mechs.spawnWall('WG', [{ centre: e.centre, width: e.gap }], speed, { gauntlet: true });
        break;
      case 'CG':
        this.mechs.spawnCG(e.fixedCentre, e.fixedGap, e.closeCentre, e.closeGap, speed, { gauntlet: true });
        break;
      case 'FS':
        for (let i = 0; i < e.count; i++) {
          if (i === 0) this.freeBlock(e.lane, speed);
          else this.streamQueue.push({ at: this.time + e.spacing * i, x: e.lane, vx: 0, speed });
        }
        break;
      case 'DG':
        this.mechs.spawnWall(
          'DG',
          e.gaps.map((gap) => ({ centre: gap.centre, width: gap.gap })),
          speed,
          { gauntlet: true },
        );
        break;
      case 'MF':
        this.mechs.spawnMF(
          e.gaps.map((gap) => ({ centre: gap.centre, width: gap.gap })),
          speed,
          e.preview,
          e.flip,
          { gauntlet: true },
        );
        this.emitBanner('MIRROR');
        break;
      case 'SZ':
        this.mechs.spawnSZ(e.x, e.width, { warn: e.warn ?? MECH.zone.warn, active: e.duration, gauntlet: true });
        this.emitBanner('SPEED ZONE');
        break;
      case 'HM':
        this.mechs.spawnHM(680, speed, {
          speedScale: e.speedScale,
          maxLateral: e.maxLateral,
          lockY: e.lockY,
          gauntlet: true,
        });
        break;
    }
  }

  private spawnSolo(L: LevelDef, code: MechanicCode): boolean {
    const speed = L.speed;
    switch (code) {
      case 'MG': {
        if (this.availableRoom() < 1) return false;
        const gap = L.mgGap;
        const centre = this.pickGapCentre(gap, gap / 2 + 120, FIELD_WIDTH - gap / 2 - 120, L);
        this.mechs.spawnMG(centre, gap, speed, { centre });
        this.lastMGAt = this.time;
        return true;
      }
      case 'BN': {
        if (this.availableRoom() < 1 || this.mechs.bouncers.length >= 2) return false;
        this.mechs.spawnBN(rand(120, 880), speed);
        return true;
      }
      case 'SP': {
        if (this.availableRoom() < 2 || this.mechs.splitters.length >= 2) return false;
        this.mechs.spawnSP(this.pickGapCentre(150, 130, 870, L), speed);
        return true;
      }
      case 'CG': {
        if (this.availableRoom() < 1) return false;
        const fixedGap = 280;
        const closeGap = 260;
        const fixedCentre = this.pickGapCentre(fixedGap, 190, 810, L);
        let closeCentre = fixedCentre + (fixedGap + closeGap) / 2 + 100;
        if (closeCentre > FIELD_WIDTH - closeGap / 2 - 20) {
          closeCentre = fixedCentre - ((fixedGap + closeGap) / 2 + 100);
        }
        if (closeCentre < closeGap / 2 + 20 || closeCentre > FIELD_WIDTH - closeGap / 2 - 20) return false;
        this.mechs.spawnCG(fixedCentre, fixedGap, closeCentre, closeGap, speed);
        return true;
      }
      case 'LS': {
        let ok = false;
        if (
          this.mechs.lasers.length === 0 &&
          this.mechs.laserCooldown <= 0 &&
          this.mechs.walls.length === 0 &&
          !this.mechs.fanBusy()
        ) {
          this.mechs.spawnLS(Math.random() < 0.5 ? 'left' : 'right', {
            warn: MECH.laser.warn,
            sweep: MECH.laser.crossing,
          });
          this.emitBanner('LASER INCOMING');
          ok = true;
        }
        // SG filler.
        if (this.availableRoom() >= 1) this.freeBlock(this.pickFreeX(L, 64), speed);
        return ok;
      }
      case 'HM': {
        if (this.availableRoom() < 1 || this.mechs.homings.length >= 1) return false;
        this.mechs.spawnHM(clamp(this.player.x + rand(-220, 220), 60, 940), speed);
        return true;
      }
      case 'FN': {
        if (
          this.mechs.fans.length === 0 &&
          this.time - this.lastFanAt >= 6 &&
          this.mechs.lasers.length === 0 &&
          this.mechs.zones.length === 0
        ) {
          this.lastFanAt = this.time;
          this.fnUsed++;
          this.mechs.spawnFN(rand(MECH.fan.hubMin, MECH.fan.hubMax));
          this.emitBanner('FAN INCOMING');
          return true;
        }
        return false;
      }
      case 'MF': {
        if (this.availableRoom() < 1) return false;
        this.spawnMirrorWall(L, speed, MECH.mirror.preview, MECH.mirror.flipTime);
        return true;
      }
      case 'SZ': {
        if (this.mechs.zones.length === 0) {
          this.szUsed++;
          const x = Math.random() < 0.5 ? rand(160, 340) : rand(660, 840);
          this.mechs.spawnSZ(x, MECH.zone.width);
          this.emitBanner('SPEED ZONE');
        }
        const z = this.mechs.zones[0];
        if (z && this.availableRoom() >= 1) {
          // At least one hazard at least 500 units outside the zone; alternate with one inside.
          const outside = z.x > 500 ? rand(80, Math.max(90, z.x - 540)) : rand(Math.min(910, z.x + 540), 920);
          const x = Math.random() < 0.5 ? outside : z.x;
          this.freeBlock(x, speed, 64, 44);
        }
        return true;
      }
      default:
        return false;
    }
  }

  private spawnMirrorWall(L: LevelDef, speed: number, preview: number, flipDur: number): void {
    let gaps: Array<{ centre: number; width: number }>;
    const useDouble = Math.random() < 0.5;
    if (useDouble) {
      const gap = 230;
      const c1 = this.pickGapCentre(gap, 200, 800, L);
      const c2 = c1 + 320 <= FIELD_WIDTH - gap / 2 - 20 ? c1 + 320 : c1 - 320;
      if (c2 < gap / 2 + 20) gaps = [{ centre: c1, width: 280 }];
      else gaps = [{ centre: c1, width: gap }, { centre: c2, width: gap }];
    } else {
      gaps = [{ centre: this.pickGapCentre(280, 300, 700, L), width: 280 }];
    }
    const canFlip = this.mechs.mirrorCooldown <= 0;
    if (canFlip) {
      this.mfUsed++;
      this.mechs.mirrorCooldown = MECH.mirror.cooldown;
      this.mechs.spawnMF(gaps, speed, Math.max(preview, MECH.mirror.preview), flipDur);
      this.emitBanner('MIRROR');
    } else {
      this.mechs.spawnWall(gaps.length > 1 ? 'DG' : 'WG', gaps, speed);
    }
  }

  private candidateCodes(L: LevelDef): LevelCode[] {
    const out: LevelCode[] = [];
    const fan = this.mechs.fanBusy();
    const inFanLanes = L.id >= 22 && fan;
    const fanSafe: readonly LevelCode[] = ['SG', 'PR', 'BN', 'FS', 'SP'];
    const sz = this.mechs.zones.length > 0;
    const ls = this.mechs.lasers.length > 0;
    const wallCodes: readonly LevelCode[] = ['WG', 'DG', 'ST', 'DR', 'MG', 'CG', 'MF', 'FN', 'LS'];
    for (const raw of L.allowed) {
      const code = raw;
      if (code === 'GT') continue;
      if (L.id === 2 && code === 'SG') continue;
      if (L.id === 13) {
        if (code === 'MG' && this.altGapMech !== 'MG') continue;
        if (code === 'CG' && this.altGapMech !== 'CG') continue;
      }
      if (L.id === 27 && code === 'SG') continue;
      if (inFanLanes && !fanSafe.includes(code)) continue;
      if (ls && !(code === 'SG' || code === 'PR')) continue;
      if (sz && wallCodes.includes(code)) continue;
      if (
        fan &&
        (code === 'FN' || code === 'LS' || code === 'MG' || code === 'CG' || code === 'MF' ||
          code === 'WG' || code === 'DG' || code === 'ST' || code === 'DR')
      ) {
        continue;
      }
      if (code === 'BN' && this.mechs.bouncers.length >= 2) continue;
      if (code === 'SP' && this.mechs.splitters.length >= 2) continue;
      if (code === 'HM' && (this.mechs.homings.length >= 1 || fan || ls)) continue;
      if (
        code === 'LS' &&
        (ls || this.mechs.laserCooldown > 0 || this.mechs.walls.length > 0 || fan || sz)
      ) {
        continue;
      }
      if (code === 'MG' && (this.time - this.lastMGAt < 1.2 || ls || fan)) continue;
      if (code === 'CG' && (ls || fan)) continue;
      if (code === 'FN' && (fan || ls || sz || (L.id === 26 && this.fnUsed >= 1))) continue;
      if (code === 'SZ' && (sz || fan || (L.id === 26 && this.szUsed >= 1))) continue;
      if (code === 'MF' && (ls || fan || (L.id === 26 && this.mfUsed >= 1))) continue;
      out.push(code);
    }
    return out;
  }

  private spawnRandom(L: LevelDef): boolean {
    const codes = this.candidateCodes(L);
    if (codes.length === 0) return false;
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = weightedCode(codes, L);
      if (this.spawnCode(L, code)) return true;
    }
    if (codes.includes('SG') && this.availableRoom() >= 1) {
      this.freeBlock(this.pickFreeX(L, 64), L.speed, 64, 44);
      return true;
    }
    if (codes.includes('PR') && this.availableRoom() >= 2) {
      this.spawnPairAt(this.pickGapCentre(280, 240, 760, L), 280, L.speed, false);
      return true;
    }
    return false;
  }

  private spawnCode(L: LevelDef, code: LevelCode): boolean {
    const speed = L.speed;
    const z = this.mechs.zones.find((zone) => zone.state === 'active') ?? null;
    switch (code) {
      case 'SG': {
        if (this.availableRoom() < 1) return false;
        const inside = z !== null && Math.random() < 0.4;
        const x = inside && z ? z.x : this.pickFreeX(L, 64);
        this.freeBlock(x, speed, 64, 44);
        return true;
      }
      case 'PR': {
        if (this.availableRoom() < 2) return false;
        const gap = L.id === 2 ? 320 : 280;
        let centre = this.pickGapCentre(gap, gap / 2 + 100, FIELD_WIDTH - gap / 2 - 100, L);
        const l = this.mechs.lasers[0];
        if (l && Math.abs(centre - l.x) < 160) {
          centre = clamp(l.x + (l.x > 500 ? -180 : 180), gap / 2 + 100, FIELD_WIDTH - gap / 2 - 100);
        }
        this.prevGapCentre = centre;
        this.spawnPairAt(centre, gap, speed, false);
        return true;
      }
      case 'WG': {
        if (this.availableRoom() < 1) return false;
        const gap = L.wallGap;
        const centre = this.pickGapCentre(gap, gap / 2 + 40, FIELD_WIDTH - gap / 2 - 40, L);
        this.mechs.spawnWall('WG', [{ centre, width: gap }], speed);
        return true;
      }
      case 'ST': {
        if (this.availableRoom() < 1) return false;
        const centre = this.pickGapCentre(300, 200, 800, L);
        this.mechs.spawnST(centre, speed, 300);
        return true;
      }
      case 'DG': {
        if (this.availableRoom() < 1) return false;
        const gap = 230;
        const c1 = this.pickGapCentre(gap, gap / 2 + 30, FIELD_WIDTH - gap / 2 - 30, L);
        const c2 = c1 <= 500 ? c1 + 320 : c1 - 320;
        if (c2 < gap / 2 + 20 || c2 > FIELD_WIDTH - gap / 2 - 20) return false;
        this.mechs.spawnWall(
          'DG',
          [{ centre: Math.min(c1, c2), width: gap }, { centre: Math.max(c1, c2), width: gap }],
          speed,
        );
        return true;
      }
      case 'DR': {
        if (this.availableRoom() < 1) return false;
        const centre = clamp(this.pickGapCentre(280, 250, 750, L), 250, 750);
        this.mechs.spawnDR(centre, 280, speed);
        return true;
      }
      case 'FS':
      case 'DS': {
        const count = code === 'DS' ? 5 : 4;
        const spacing = code === 'DS' ? 0.3 : 0.32;
        if (this.availableRoom() < count) return false;
        const x = this.pickFreeX(L, 64);
        const vx = code === 'DS' ? (x <= 500 ? 90 : -90) : 0;
        this.freeBlock(x, speed, 64, 44, vx);
        for (let i = 1; i < count; i++) this.streamQueue.push({ at: this.time + spacing * i, x, vx, speed });
        return true;
      }
      case 'CO':
      case 'CC': {
        if (this.availableRoom() < 4) return false;
        const centre = this.pickGapCentre(240, 150, FIELD_WIDTH - 150, L);
        this.spawnCorridor(centre, 240, 4, speed);
        return true;
      }
      case 'MG': {
        if (this.availableRoom() < 1 || this.time - this.lastMGAt < 1.2) return false;
        const gap = L.mgGap;
        const centre = this.pickGapCentre(gap, gap / 2 + 120, FIELD_WIDTH - gap / 2 - 120, L);
        this.mechs.spawnMG(centre, gap, speed, { centre });
        this.lastMGAt = this.time;
        if (L.id === 13) this.altGapMech = 'CG';
        return true;
      }
      case 'BN': {
        if (this.availableRoom() < 1 || this.mechs.bouncers.length >= 2) return false;
        this.mechs.spawnBN(this.pickFreeX(L, 70), speed);
        return true;
      }
      case 'LS': {
        if (this.availableRoom() < 1) return false;
        if (this.mechs.lasers.length > 0 || this.mechs.laserCooldown > 0) return false;
        if (this.mechs.walls.length > 0 || this.mechs.fanBusy()) return false;
        this.mechs.spawnLS(Math.random() < 0.5 ? 'left' : 'right', {
          warn: MECH.laser.warn,
          sweep: MECH.laser.crossing,
        });
        this.emitBanner('LASER INCOMING');
        return true;
      }
      case 'SP': {
        if (this.availableRoom() < 2 || this.mechs.splitters.length >= 2) return false;
        this.mechs.spawnSP(this.pickGapCentre(150, 130, 870, L), speed);
        return true;
      }
      case 'CG': {
        if (this.availableRoom() < 1) return false;
        const fixedGap = 280;
        const closeGap = 260;
        const fixedCentre = this.pickGapCentre(fixedGap, 190, 810, L);
        let closeCentre = fixedCentre + (fixedGap + closeGap) / 2 + 100;
        if (closeCentre > FIELD_WIDTH - closeGap / 2 - 20) {
          closeCentre = fixedCentre - ((fixedGap + closeGap) / 2 + 100);
        }
        if (closeCentre < closeGap / 2 + 20 || closeCentre > FIELD_WIDTH - closeGap / 2 - 20) return false;
        this.mechs.spawnCG(fixedCentre, fixedGap, closeCentre, closeGap, speed);
        if (L.id === 13) this.altGapMech = 'MG';
        return true;
      }
      case 'HM': {
        if (this.availableRoom() < 1 || this.mechs.homings.length >= 1) return false;
        if (this.mechs.lasers.length > 0 && L.id < 17) return false;
        let x = clamp(this.player.x + rand(-260, 260), 60, FIELD_WIDTH - 60);
        const l = this.mechs.lasers[0];
        if (l && Math.abs(x - l.x) < 200) {
          x = clamp(l.x + (l.x > 500 ? -220 : 220), 60, FIELD_WIDTH - 60);
        }
        this.mechs.spawnHM(x, speed);
        return true;
      }
      case 'FN': {
        if (L.id === 26 && this.fnUsed >= 1) return false;
        if (this.availableRoom() < 1 || this.mechs.fans.length > 0 || this.mechs.fanClear > 0) return false;
        if (
          this.mechs.lasers.length > 0 ||
          this.mechs.zones.length > 0 ||
          this.mechs.walls.length > 0
        ) {
          return false;
        }
        if (this.time - this.lastFanAt < 1.5) return false;
        this.lastFanAt = this.time;
        this.fnUsed++;
        this.mechs.spawnFN(rand(MECH.fan.hubMin, MECH.fan.hubMax));
        this.emitBanner('FAN INCOMING');
        return true;
      }
      case 'MF': {
        if (this.availableRoom() < 1) return false;
        if (this.mechs.lasers.length > 0 || this.mechs.fans.length > 0) return false;
        if (L.id === 26 && this.mfUsed >= 1) return false;
        this.spawnMirrorWall(L, speed, MECH.mirror.preview, MECH.mirror.flipTime);
        return true;
      }
      case 'SZ': {
        if (L.id === 26 && this.szUsed >= 1) return false;
        if (
          this.availableRoom() < 1 ||
          this.mechs.zones.length > 0 ||
          this.mechs.fans.length > 0
        ) {
          return false;
        }
        this.szUsed++;
        this.mechs.spawnSZ(this.pickZoneX(), MECH.zone.width);
        this.emitBanner('SPEED ZONE');
        return true;
      }
      case 'GT':
        return false;
    }
  }

  /** DEEP REDLINE: new mechanics join Infinite after 240 s, in spec order. */
  /** Infinite opening pattern: gentle outer singles first, then tight gates and pickets. */
  private spawnOpeningGroup(W: number): void {
    const t = this.time;
    const speed = speedFor(t);
    const lanes = [W * 0.08, W * 0.5, W * 0.92] as const;
    const i = this.openingSpawns;
    if (i < 19) {
      const lane = i % 2 === 0 ? 0 : 2;
      this.addLaneBlock(lanes[lane], speed, Math.min(220, W * 0.22), 44);
      this.spawnLog.push({ time: t, kind: 'OPENING', type: 'SOLO', lanes: [lane], freeLane: 1 });
      return;
    }
    // 11-spawn cycle: narrow pair gate (one lane free), left picket, right picket,
    // mirror gate, right picket, left picket. Every lane stays >= 1.2 s apart and
    // every spawn leaves one lane clear for the full .80 s window either side.
    const cycle: ReadonlyArray<['P' | 'S', number]> = [
      ['P', 0],
      ['S', 0],
      ['S', 2],
      ['P', 2],
      ['S', 2],
      ['S', 0],
      ['P', 0],
      ['S', 0],
      ['S', 2],
      ['P', 2],
      ['S', 2],
    ];
    const [kind, lane] = cycle[i - 19];
    if (kind === 'P') {
      const blocked = [0, 1, 2].filter((l) => l !== lane);
      this.mechs.spawnWall('WG', [{ centre: lanes[lane], width: 50 }], speed);
      this.spawnLog.push({ time: t, kind: 'OPENING', type: 'PAIR', lanes: blocked, freeLane: lane });
    } else {
      this.addLaneBlock(lanes[lane], speed, 40, 44);
      this.spawnLog.push({
        time: t,
        kind: 'OPENING',
        type: 'SOLO',
        lanes: [lane],
        freeLane: lane === 0 ? 2 : 0,
      });
    }
  }

  private addLaneBlock(x: number, speed: number, w: number, h = 44): void {
    this.obstacles.push({
      id: this.nextObstacleId++,
      kind: 'block',
      x,
      y: -h / 2 - 24,
      w,
      h,
      vx: 0,
      vy: speed,
      phase: this.dailyMode ? this.rr(0, TAU) : rand(0, TAU),
      free: true,
    });
  }

  private updateLateCampaignSpawns(dt: number, _W: number): void {
    const L = this.campaign;
    if (!L) return;
    if (L.id === 70 && !this.lateExtraWall && this.time >= 45) {
      this.lateExtraWall = true;
      this.mechs.spawnWall('WG', [{ centre: LATE_LANES[1], width: 360 }], L.speed);
      this.lateLaneBlockedAt[0] = 45;
      this.lateLaneBlockedAt[2] = 45;
      this.lateLaneFreeAt[0] = 45 + 1.22;
      this.lateLaneFreeAt[2] = 45 + 1.22;
      this.lateLaneShieldUntil[1] = 45 + 0.82;
      this.spawnLog.push({ time: this.time, kind: 'EXTRA', type: 'WALL', level: 70, freeLane: 1 });
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const ok = this.spawnLateGroup(L);
      this.spawnTimer = ok ? L.interval : 0.02;
    }
  }

  private spawnLateGroup(L: LevelDef): boolean {
    const cycle = L.patternData?.cycle ?? LATE_CYCLES[L.id];
    if (!cycle) return false;
    const rule = L.patternData?.rule;
    const t = this.time;
    const speed = L.speed;
    const lanes = LATE_LANES;
    // Keep the open gap between adjacent lane blocks at or above the 128 px floor.
    const fairGap = Math.max(FAIR_GAP_FLOOR_PX, L.patternData?.fairGap ?? FAIR_GAP_FLOOR_PX);
    const maxBlockW = lanes[1] - lanes[0] - fairGap;
    const soloW = Math.min(LATE_BLOCK_WIDTHS.solo, maxBlockW);
    const pairW = Math.min(LATE_BLOCK_WIDTHS.pair, maxBlockW);
    let type = cycle[this.lateCursor % cycle.length];
    // Twin Gates: no laser in the first 6 s (delay the slot to keep the 7/1/2 mix exact).
    if (L.id === 61 && t < 6 + 1e-6 && type === 'L') return false;
    // L70 extra wall at 45 s covers the two outer lanes. Keep that gate's lanes
    // lane-spacing safe and keep laser safe lanes clear around the wall.
    const extraGuard = L.id === 70 && t > 45 - 1.22 && t < 45 + 1.22;
    const extraFreeGuard = L.id === 70 && t > 45 - 0.82 && t < 45 + 0.82;
    const laneReady = (lane: number) =>
      this.lateLaneFreeAt[lane] <= t + 1e-6 &&
      this.lateLaneShieldUntil[lane] <= t + 1e-6 &&
      !(extraGuard && (lane === 0 || lane === 2)) &&
      !(extraFreeGuard && lane === 1);
    const laneClearPast = (lane: number) => this.lateLaneBlockedAt[lane] <= t - 0.82;
    const commitLane = (lane: number) => {
      this.lateLaneBlockedAt[lane] = t;
      this.lateLaneFreeAt[lane] = t + 1.22;
    };

    if (type === 'S') {
      const stairRule = rule === 'stair' || (!rule && (L.id === 63 || L.id === 69));
      const outerRule = rule === 'outer' || (!rule && L.id === 65);
      let pref = this.lateStairCursor % 3;
      if (stairRule) {
        pref = this.lateStairCursor % 3;
      } else if (outerRule) {
        pref = this.lateOuterCursor % 2 === 0 ? 0 : 2;
      } else {
        pref = (this.lateCursor + 1) % 3;
      }
      if (!laneReady(pref)) return false;
      const blocked = pref;
      const openLanes = [0, 1, 2].filter((lane) => lane !== blocked);
      const free = openLanes.find(laneClearPast);
      if (free === undefined) return false;
      if (stairRule) this.lateStairCursor = (blocked + 1) % 3;
      else if (outerRule) this.lateOuterCursor++;
      this.lateCursor++;
      if (L.id === 61) {
        const gaps = openLanes.map((lane) => ({ centre: lanes[lane], width: 300 }));
        this.mechs.spawnWall('DG', gaps, speed);
        commitLane(blocked);
        this.lateLaneShieldUntil[free] = t + 0.82;
        this.spawnLog.push({ time: t, kind: 'LATE', level: L.id, type: 'SOLO', lanes: [blocked], freeLanes: [free] });
      } else {
        this.addLaneBlock(lanes[blocked], speed, soloW, 44);
        commitLane(blocked);
        this.lateLaneShieldUntil[free] = t + 0.82;
        this.spawnLog.push({
          time: t,
          kind: 'LATE',
          level: L.id,
          type: 'SOLO',
          lanes: [blocked],
          freeLanes: [free],
        });
      }
      return true;
    }

    if (type === 'P') {
      const pairShift = rule === 'pair-shift' || (!rule && L.id === 62);
      const pairHold = rule === 'pair-hold' || (!rule && L.id === 66);
      const pairAlt = rule === 'pair-alt' || (!rule && L.id === 67);
      const centerHold = rule === 'center-hold' || (!rule && L.id === 65);
      let preferredFree = 1;
      if (pairShift) {
        preferredFree = (this.lateLastPairFree + this.lateLasersSincePair) % 3;
      } else if (pairHold) {
        preferredFree = this.lateLastPairFree;
      } else if (pairAlt) {
        preferredFree = this.lateLastPairFree === 0 ? 2 : 0;
      } else if (centerHold) {
        preferredFree = 1;
      } else {
        preferredFree = this.lateLastPairFree;
      }
      const free = preferredFree;
      const blocked = [0, 1, 2].filter((lane) => lane !== free);
      if (!blocked.every(laneReady) || !laneClearPast(free)) return false;
      this.lateCursor++;
      for (const lane of blocked) {
        this.addLaneBlock(lanes[lane], speed, pairW, 44);
        commitLane(lane);
      }
      this.lateLaneShieldUntil[free] = t + 0.82;
      this.lateLastPairFree = free;
      if (pairShift) this.lateLasersSincePair = 0;
      this.spawnLog.push({ time: t, kind: 'LATE', level: L.id, type: 'PAIR', lanes: blocked, freeLane: free });
      return true;
    }

    // LASER
    if (L.id === 70 && Math.abs(t - 45) < 0.82) return false;
    let side: 'left' | 'right' = this.lateLaserSide === 'left' ? 'right' : 'left';
    if (t - this.lateLaserAt < 1.45) side = this.lateLaserSide;
    // Keep the lane on the far side of the sweep clear for .80 s before spawn.
    const safeLane = side === 'left' ? 2 : 0;
    if (!laneClearPast(safeLane)) return false;
    // Overlapping opposite-side beams would cover the whole field. Keep close beams on one side.
    this.lateCursor++;
    this.mechs.spawnLS(side, { warn: MECH.laser.warn, sweep: MECH.laser.crossing });
    this.lateLaserSide = side;
    this.lateLaserAt = t;
    this.lateLaneShieldUntil[safeLane] = t + 0.82;
    if (rule === 'pair-shift' || (!rule && L.id === 62)) this.lateLasersSincePair++;
    this.spawnLog.push({ time: t, kind: 'LATE', level: L.id, type: 'LASER', side, safeLane });
    return true;
  }

  private updateDeepMechanics(dt: number, W: number): void {
    if (this.time < DIFFICULTY.deepStart) return;
    this.deepMechTimer -= dt;
    if (this.deepMechTimer > 0) return;
    this.deepMechTimer = 7.5;
    const unlocked = ['BN', 'LS', 'SP', 'HM', 'FN', 'MF', 'SZ'].filter((code) =>
      deepMechanicActive(code, this.time),
    );
    if (unlocked.length === 0) return;
    const code = unlocked[Math.floor(Math.random() * unlocked.length)];
    const speed = infiniteSpeedFor(this.time);
    const room = DIFFICULTY.maxHazards - this.obstacles.length - this.mechs.hazardCost();
    const fan = this.mechs.fanBusy();
    if (room < 1) return;
    switch (code) {
      case 'BN':
        if (this.mechs.bouncers.length < 2 && !fan) {
          this.mechs.spawnBN(rand(120, W - 120), speed);
        }
        break;
      case 'LS':
        if (this.mechs.lasers.length === 0 && this.mechs.laserCooldown <= 0 && this.mechs.walls.length === 0 && !fan) {
          this.mechs.spawnLS(Math.random() < 0.5 ? 'left' : 'right', {
            warn: MECH.laser.warn,
            sweep: MECH.laser.crossing,
          });
        }
        break;
      case 'SP':
        if (room >= 2 && this.mechs.splitters.length < 2) {
          this.mechs.spawnSP(rand(160, W - 160), speed);
        }
        break;
      case 'HM':
        if (this.mechs.homings.length < 1 && this.mechs.lasers.length === 0) {
          this.mechs.spawnHM(clamp(this.player.x + rand(-260, 260), 60, W - 60), speed);
        }
        break;
      case 'FN':
        if (
          this.mechs.fans.length === 0 &&
          this.mechs.fanClear <= 0 &&
          this.mechs.lasers.length === 0 &&
          this.mechs.zones.length === 0
        ) {
          this.mechs.spawnFN(clamp(rand(470, 530), 360, Math.max(361, W - 360)));
        }
        break;
      case 'MF':
        if (this.mechs.lasers.length === 0 && !fan && this.mechs.mirrorCooldown <= 0) {
          this.mechs.mirrorCooldown = MECH.mirror.cooldown;
          const gap = 240;
          const c = rand(gap / 2 + 60, W - gap / 2 - 60);
          this.mechs.spawnMF([{ centre: c, width: gap }], speed, MECH.mirror.preview, MECH.mirror.flipTime);
        }
        break;
      case 'SZ':
        if (this.mechs.zones.length === 0 && !fan) {
          const x =
            Math.random() < 0.5
              ? rand(110, Math.max(111, W * 0.34))
              : rand(Math.min(W - 111, W * 0.66), Math.max(112, W - 110));
          this.mechs.spawnSZ(x, MECH.zone.width);
        }
        break;
    }
  }

  private moveObstacles(dt: number): void {
    const W = this.world.width;
    const pad = 8;
    // Slow-Mo: hazards fall at 60% speed, including the ones already on screen.
    // Playfield long press is hold-to-slow only; Steady field ignores Speed Zone boosts.
    const slow = (this.powers.slow > 0 ? POWER.slowFactor : 1) * (this.slowHold ? 0.6 : 1);
    for (const o of this.obstacles) {
      // Campaign Speed Zones: free hazards inside fall at 1.35x. Steady field keeps start speed.
      const zone = this.campaign && !this.steady ? this.mechs.speedFactor(o) : 1;
      o.y += o.vy * dt * slow * zone;
      o.phase += dt;
      if (o.vx !== 0) {
        o.x += o.vx * dt;
        if (o.bounce === false) continue;
        const half = o.w / 2;
        if (o.x - half < -pad) {
          o.x = -pad + half;
          o.vx = Math.abs(o.vx);
        } else if (o.x + half > W + pad) {
          o.x = W + pad - half;
          o.vx = -Math.abs(o.vx);
        }
      }
    }
  }

  private movePickups(dt: number): void {
    const p = this.player;
    const magnet = this.powers.magnet > 0;
    for (const q of this.pickups) {
      if (magnet && q.kind === 'bonus') {
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const dist = Math.hypot(dx, dy);
        if (dist < POWER.magnetRadius && dist > 1) {
          q.x += (dx / dist) * POWER.magnetSpeed * dt;
          q.y += (dy / dist) * POWER.magnetSpeed * dt;
          q.phase += dt;
          continue;
        }
      }
      q.y += q.vy * dt;
      q.phase += dt;
    }
    for (const t of this.powerTokens) {
      t.y += t.vy * dt;
      t.phase += dt;
    }
  }

  private cull(): void {
    const H = this.world.height;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (o.y - o.h / 2 > H + 70) {
        this.obstacles.splice(i, 1);
        // Wave 3: a hazard cleanly past the bottom while the run is live counts as dodged.
        // Never counts while dying, paused, in menus or in a duel (those do not step here).
        if (this.mode === 'running' && this.player.alive) this.hazardsDodged++;
        // Daily quests: count a hazard that leaves through the bottom while the loop is running.
        if (this.mode === 'running') {
          this.dodges++;
          this.onEvent({ type: 'dodge' });
        }
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      if (this.pickups[i].y - this.pickups[i].radius > H + 50) this.pickups.splice(i, 1);
    }
    for (let i = this.powerTokens.length - 1; i >= 0; i--) {
      if (this.powerTokens[i].y - this.powerTokens[i].radius > H + 50) this.powerTokens.splice(i, 1);
    }
  }

  private collide(): void {
    const p = this.player;
    const hitR = PLAYER.hitRadius;
    const inset = PLAYER.hazardInset;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      // Hazards are treated 2.5 units smaller on every side: forgiving, but the orb looks the same.
      const hit = circleHitsRect(
        p.x,
        p.y,
        hitR,
        o.x - o.w / 2 + inset,
        o.y - o.h / 2 + inset,
        Math.max(1, o.w - inset * 2),
        Math.max(1, o.h - inset * 2),
      );
      if (!hit) continue;
      if (this.invulnerable) continue;
      // Ghost: no hazard can hit, and the shield does not smash while it is on.
      if (this.powers.ghost > 0) {
        if (!this.ghostTouched.has(o.id)) {
          this.ghostTouched.add(o.id);
          this.ghostPasses++;
          this.onEvent({ type: 'ghost-pass', count: this.ghostPasses });
        }
        continue;
      }
      if (this.shieldTime > 0) {
        this.obstacles.splice(i, 1);
        this.smashes++;
        if (!this.campaign) this.addScore(SCORING.smashPoints * this.scoreMultiplier());
        this.graceTime = PLAYER.smashGrace;
        this.bumpCombo();
        this.smashFx(o);
        this.onEvent({ type: 'smash' });
      } else if (this.graceTime > 0 || this.mercyTime > 0) {
        // Forgiveness window: pass through without damage.
      } else {
        this.die(o);
        return;
      }
    }

    // Campaign mechanics (walls, bouncing hazards, lasers, splitters, fans, motes).
    const mhit = this.mechs.hitTest(p.x, p.y, hitR);
    if (mhit) {
      // Any contact with the active boss wall fails this beat's clean pass, even when a
      // shield, ghost or mercy saves the player.
      if (this.boss5 && this.boss5.activeKind === 'wall') this.boss5.activeClean = false;
      if (this.invulnerable || this.powers.ghost > 0) {
        // No damage while invulnerable or in Ghost.
        if (!this.invulnerable && this.powers.ghost > 0) {
          const refId = (mhit.ref as { id?: number }).id ?? 0;
          if (refId && !this.ghostMechTouched.has(refId)) {
            this.ghostMechTouched.add(refId);
            this.ghostPasses++;
            this.onEvent({ type: 'ghost-pass', count: this.ghostPasses });
          }
        }
      } else if (this.shieldTime > 0) {
        // A non-destructible hazard (laser, fan, wall) stays in contact. The
        // shield absorbs that same hazard once; later frames pass quietly.
        const ref = mhit.ref as object | undefined;
        const alreadyAbsorbed = ref ? this.shieldAbsorbed.has(ref) : false;
        if (!alreadyAbsorbed) {
          if (ref) this.shieldAbsorbed.add(ref);
          this.mechs.smash(mhit);
          this.smashes++;
          if (!this.campaign) this.addScore(SCORING.smashPoints * this.scoreMultiplier());
          this.graceTime = PLAYER.smashGrace;
          this.bumpCombo();
          this.smashFx({ x: mhit.x, y: mhit.y, w: mhit.w, h: mhit.h });
          this.onEvent({ type: 'smash' });
        }
      } else if (this.graceTime > 0 || this.mercyTime > 0) {
        // Forgiveness window: pass through without damage.
      } else {
        if (this.boss4Run?.active) this.boss4MarkWallHit(mhit.ref);
        this.dieFrom(mhit.x, mhit.y, mhit.w, mhit.h);
        return;
      }
    }

    // BOSS 05 BOUNCE CORE: bounce orbs use the live hit radius and teammate rules.
    if (this.boss5) {
      const b = this.boss5;
      for (let i = this.boss5Orbs.length - 1; i >= 0; i--) {
        const orb = this.boss5Orbs[i];
        const dx = p.x - orb.x;
        const dy = p.y - orb.y;
        const reach = PLAYER.hitRadius + Math.max(1, orb.radius - PLAYER.hazardInset);
        if (dx * dx + dy * dy > reach * reach) continue;
        if (b.activeKind === 'volley') b.activeClean = false;
        if (this.invulnerable) continue;
        if (this.powers.ghost > 0) continue;
        if (this.shieldTime > 0) {
          this.boss5Orbs.splice(i, 1);
          this.smashes++;
          this.bumpCombo();
          this.smashFx({ x: orb.x, y: orb.y, w: orb.radius * 2, h: orb.radius * 2 });
          this.onEvent({ type: 'smash' });
          continue;
        }
        if (this.graceTime > 0 || this.mercyTime > 0) continue;
        this.dieFrom(orb.x, orb.y, orb.radius * 2, orb.radius * 2);
        return;
      }
    }

    // BOSS 04 P3 sweepers: normal crash; the pair's clean pips are marked lost.
    if (this.boss4Run?.active && !this.invulnerable && this.powers.ghost <= 0 && !(this.graceTime > 0 || this.mercyTime > 0)) {
      for (const s of this.boss4Sweepers) {
        if (
          circleHitsRect(
            p.x,
            p.y,
            hitR,
            s.x - s.w / 2 + inset,
            s.y - s.h / 2 + inset,
            Math.max(1, s.w - inset * 2),
            Math.max(1, s.h - inset * 2),
          )
        ) {
          this.boss4MarkGroupHit(s.group);
          this.dieFrom(s.x, s.y, s.w, s.h);
          return;
        }
      }
    }


    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const q = this.pickups[i];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const reach = PLAYER.hitRadius + q.radius + PLAYER.pickupBonus;
      if (dx * dx + dy * dy > reach * reach) continue;
      this.pickups.splice(i, 1);
      if (!this.extrasOff) p.pulse = 1;
      if (q.kind === 'shield') {
        this.shieldTime = SHIELD.duration;
        if (this.campaign) this.addScore(CAMPAIGN_SCORING.shield * this.scoreMultiplier());
        this.bumpCombo();
        this.addFloater(q.x, q.y - 14, 'SHIELD', 34, '255,214,102', 1.0, -46);
        this.pickupFx(q.x, q.y, true);
        this.onEvent({ type: 'pickup', kind: 'shield' });
      } else {
        const points = (this.campaign ? CAMPAIGN_SCORING.star : SCORING.bonusPoints) * this.scoreMultiplier();
        this.addScore(points);
        this.bumpCombo();
        this.addStarPop(q.x, q.y, `+${Math.round(points)}`);
        this.starPickupFx(q.x, q.y);
        this.onEvent({ type: 'pickup', kind: 'bonus' });
      }
    }

    // Power tokens: collect when the orb edge touches the glow (POWER.reach = 74).
    // A locked protective token stays on the field.
    for (let i = this.powerTokens.length - 1; i >= 0; i--) {
      const t = this.powerTokens[i];
      const dx = t.x - p.x;
      const dy = t.y - p.y;
      if (dx * dx + dy * dy > POWER.reach * POWER.reach) continue;
      if ((t.kind === 'slow' || t.kind === 'ghost') && this.protectLock > 0) continue;
      this.powerTokens.splice(i, 1);
      this.applyPower(t.kind);
    }
  }

  private spawnPowerToken(): void {
    const W = this.world.width;
    const r = POWER.radius;
    const kind = pickPowerKind(this.dailyRng);
    const x = clamp(this.player.x + this.rr(-0.3, 0.3) * W, 44 + r, Math.max(44 + r + 1, W - 44 - r));
    this.powerTokens.push({
      id: this.nextPowerId++,
      kind,
      x,
      y: -r - 20,
      vy: POWER.fallSpeed,
      radius: r,
      phase: this.rr(0, TAU),
    });
  }

  /** Apply a collected power. Bomb and Aegis are instant; the others fill their slot. */
  private applyPower(kind: PowerKind): void {
    const p = this.player;
    if (!this.extrasOff) p.pulse = 1;
    // Campaign: collecting any power token pays 100 x m(L).
    if (this.campaign) this.addScore(CAMPAIGN_SCORING.token * this.scoreMultiplier());
    if (kind === 'aegis') {
      // Two shield charges: one active now and one extra charge when it ends.
      this.shieldTime = SHIELD.duration;
      this.shieldCharges = POWER.aegisCharges;
      this.bumpCombo();
      this.powerPickupFx(p.x, p.y, 'aegis');
      this.onEvent({ type: 'power', kind, duration: 0 });
      return;
    }
    if (kind === 'bomb') {
      let cleared = this.obstacles.length;
      const mechCleared = this.mechs.clearAll();
      cleared += mechCleared;
      const points = this.campaign
        ? cleared * CAMPAIGN_SCORING.bombPerHazard
        : Math.min(POWER.bombMaxPoints, cleared * POWER.bombPoints);
      this.obstacles.length = 0;
      if (points > 0) this.addScore(points * this.scoreMultiplier());
      this.bumpCombo();
      // Pickup cue for the bomb token (non-RM ring/sparks + 30 ms freeze), then the smash.
      if (!this.reducedMotion && !this.calm) this.powerPickupFx(p.x, p.y, 'bomb');
      this.bombFx(p.x, p.y);
      this.onEvent({ type: 'bomb', cleared, points });
      return;
    }
    const duration =
      kind === 'slow'
        ? POWER.slowDuration
        : kind === 'ghost'
          ? POWER.ghostDuration
          : kind === 'magnet'
            ? POWER.magnetDuration
            : POWER.doubleDuration;
    // A new Ghost token starts a fresh "one Ghost" count; refreshing during Ghost keeps it.
    if (kind === 'ghost' && this.powers.ghost <= 0) {
      this.ghostPasses = 0;
      this.ghostTouched.clear();
      this.ghostMechTouched.clear();
    }
    // A new token of the same slot replaces it and refreshes the timer.
    this.powers[kind] = duration;
    this.bumpCombo();
    this.powerPickupFx(p.x, p.y, kind);
    this.onEvent({ type: 'power', kind, duration });
  }

  /** Shared power-up pickup cue: ring 12 -> 56u, 8 sparks in the pickup colour, 30 ms freeze. */
  private powerPickupFx(x: number, y: number, kind: PowerKind): void {
    const pr = FEEL.powerRing;
    const rgb = POWER_COLORS[kind];
    this.lastIcon = { kind };
    this.juiceRing('power', x, y, pr.r0, pr.r1, pr.ms, pr.width, rgb, pr.rmMs);
    if (this.reducedMotion || this.calm) return;
    this.particles.emit({
      count: FEEL.powerSparks,
      x,
      y,
      speedMin: 60,
      speedMax: 240,
      lifeMin: 0.18,
      lifeMax: 0.32,
      sizeMin: 1.8,
      sizeMax: 4.2,
      colors: [rgb, '255,255,255'],
      shape: 'spark',
      drag: 2.6,
      alpha: 0.95,
    });
    this.logSparks('power', FEEL.powerSparks, rgb);
    this.freeze(FEEL.powerFreezeMs);
  }

  private bombFx(x: number, y: number): void {
    this.bombEvents++;
    const b = FEEL.bomb;
    this.lastIcon = { kind: 'bomb' };
    // Reduce Motion: one 260 ms static ring and the sound only.
    this.juiceRing('bomb', x, y, b.r0, b.r1, b.ms, b.width, b.rgb, b.rmMs);
    if (this.reducedMotion || this.calm) return;
    this.particles.emit({
      count: FEEL.bombSparks,
      x,
      y,
      speedMin: 120,
      speedMax: 520,
      lifeMin: 0.26,
      lifeMax: 0.42,
      sizeMin: 2,
      sizeMax: 5.5,
      colors: ['255,90,54', '255,159,67', '255,211,77'],
      shape: 'spark',
      drag: 2.4,
      alpha: 0.95,
    });
    this.logSparks('bomb', FEEL.bombSparks, '255,159,67');
    this.addGlow('screen', 0, 0, FEEL.bombGlow.rgb, FEEL.bombGlow.peak, FEEL.bombGlow.upMs, FEEL.bombGlow.downMs);
    this.freeze(FEEL.bombFreezeMs);
    this.shakeWith(FEEL.bombShake, FEEL.bombShakeMs);
  }

  private spawnPickup(kind: PickupKind): void {
    const W = this.world.width;
    const r = PICKUP.radius;
    const minX = 44 + r;
    const maxX = W - 44 - r;
    if (maxX <= minX) return;

    let x = clamp(this.player.x + this.rr(-0.32, 0.32) * W, minX, maxX);
    for (let i = 0; i < 7; i++) {
      const candidate = i % 2 === 0 ? this.rr(minX, maxX) : clamp(this.player.x + this.rr(-0.34, 0.34) * W, minX, maxX);
      const blocked = this.obstacles.some(
        (o) => o.y - o.h / 2 < 260 && Math.abs(o.x - candidate) < o.w / 2 + r + 26,
      );
      if (!blocked) {
        x = candidate;
        break;
      }
    }

    const speed = Math.min(PICKUP.speedMax, PICKUP.speedBase + PICKUP.speedPerSecond * this.time);
    this.pickups.push({
      id: this.nextPickupId++,
      kind,
      x,
      y: -r - 16,
      vy: speed,
      radius: r,
      phase: this.rr(0, TAU),
    });
  }

  private dieFrom(x: number, y: number, w: number, h: number): void {
    this.die({ x, y, w, h });
  }

  private die(_obstacle: { x: number; y: number; w: number; h: number }): void {
    const p = this.player;
    p.alive = false;
    this.mode = 'dying';
    this.shieldTime = 0;
    this.shieldCharges = 0;
    this.feverTime = 0;
    this.graceTime = 0;
    this.mercyTime = 0;
    this.powers = { slow: 0, ghost: 0, magnet: 0, double: 0 };
    this.protectLock = 0;
    this.combo = 0;
    this.comboTrail.length = 0;
    this.resetTrailSamples();
    const go = FEEL.gameover;
    const pink = JUICE_PALETTE[1];
    const bossMuted = Boolean(this.boss5) && this.extrasOff;
    const calmBoss = this.calm && Boolean(this.campaign?.boss4);
    // Pink ring + 16 shards at the hit (all finish inside 400 ms). Reduce Motion keeps a static ring only.
    // BOSS 05 under Calm Play or Reduce Motion has no hit pop at all.
    if (!bossMuted && !calmBoss) this.juiceRing('gameover', p.x, p.y, go.ringR0, go.ringR1, go.ringMs, 6, pink, go.rmRingMs);
    if ((this.calm || this.reducedMotion) && !bossMuted && !calmBoss && this.allowFlash('hit')) this.hitTint = 0.12;
    if (!this.extrasOff && !calmBoss) {
      this.particles.emit({
        count: go.shards,
        x: p.x,
        y: p.y,
        speedMin: 90,
        speedMax: 460,
        lifeMin: 0.18,
        lifeMax: 0.34,
        sizeMin: 3,
        sizeMax: 8,
        colors: [JUICE_PALETTE[1], JUICE_PALETTE[0], JUICE_PALETTE[3]],
        shape: 'shard',
        drag: 1.8,
        gravity: 200,
        rotSpeed: 12,
        alpha: 0.95,
      });
      this.logSparks('gameover', go.shards, pink);
      this.shakeWith(go.shake, go.shakeMs);
      this.hitStop('death');
      // Red/mythic box skins get a capped death bloom on top of the normal burst.
      if (this.skin.box?.tier === 'red' || this.skin.box?.tier === 'mythic') {
        this.particles.ring(p.x, p.y, p.radius * 0.8, 420, 0.5, 8, this.skin.glow);
        this.particles.emit({
          count: 18,
          x: p.x,
          y: p.y,
          speedMin: 80,
          speedMax: 380,
          lifeMin: 0.22,
          lifeMax: 0.42,
          sizeMin: 2.4,
          sizeMax: 6,
          colors: this.skin.trail,
          shape: 'sparkle',
          drag: 1.9,
          gravity: 120,
          alpha: 0.9,
        });
      }
    }
    this.onEvent({ type: 'death' });
  }

  /** Shield block: ring 28 -> 84u (320 ms), 10 blue shards, local blue glow, 40 ms freeze, 4u shake. */
  private smashFx(o: { x: number; y: number; w: number; h: number }): void {
    const p = this.player;
    const x = clamp(p.x, o.x - o.w / 2, o.x + o.w / 2);
    const y = clamp(p.y, o.y - o.h / 2, o.y + o.h / 2);
    const sh = FEEL.shieldHit;
    if (!this.reducedMotion) {
      this.addFloater(
        o.x,
        o.y - 10,
        `+${Math.round(SCORING.smashPoints * this.scoreMultiplier())}`,
        26,
        '255,214,102',
        0.72,
        -34,
      );
    }
    this.juiceRing('shield-hit', x, y, sh.r0, sh.r1, sh.ms, sh.width, sh.rgb, sh.rmMs);
    if ((this.calm || this.reducedMotion) && this.allowFlash('hit')) this.hitTint = 0.12;
    if (this.reducedMotion) return;
    this.particles.emit({
      count: FEEL.shieldShards,
      x,
      y,
      speedMin: 120,
      speedMax: 420,
      lifeMin: 0.2,
      lifeMax: 0.34,
      sizeMin: 3,
      sizeMax: 7,
      colors: ['88,166,255', '165,243,252', '53,242,255'],
      shape: 'shard',
      drag: 1.8,
      gravity: 180,
      rotSpeed: 10,
      alpha: 0.95,
    });
    this.logSparks('shield-hit', FEEL.shieldShards, sh.rgb);
    this.addGlow('local', p.x, p.y, FEEL.shieldGlow.rgb, FEEL.shieldGlow.peak, FEEL.shieldGlow.upMs, FEEL.shieldGlow.downMs);
    if (this.boss5) this.hitStop('boss');
    else this.freeze(FEEL.shieldFreezeMs);
    this.shakeWith(FEEL.shieldShake, FEEL.shieldShakeMs);
  }

  /** Star collect: ring 10 -> 44u (220 ms), 8 gold sparks; Reduce Motion keeps the ring only. */
  private starPickupFx(x: number, y: number): void {
    const st = FEEL.star;
    this.juiceRing('star', x, y, st.r0, st.r1, st.ms, st.width, st.rgb, st.rmMs);
    if (this.reducedMotion || this.calm) return;
    this.particles.emit({
      count: FEEL.starSparks,
      x,
      y,
      speedMin: 60,
      speedMax: 240,
      lifeMin: 0.18,
      lifeMax: 0.32,
      sizeMin: 1.8,
      sizeMax: 4,
      colors: ['255,211,77', '255,227,150', '255,243,196'],
      shape: 'spark',
      drag: 2.6,
      alpha: 0.95,
    });
    this.logSparks('star', FEEL.starSparks, st.rgb);
  }

  private pickupFx(x: number, y: number, shield: boolean): void {
    if (this.reducedMotion || this.calm) return;
    this.shake = Math.max(this.shake, 4);
    this.particles.emit({
      count: shield ? 30 : 22,
      x,
      y,
      speedMin: 80,
      speedMax: shield ? 420 : 350,
      lifeMin: 0.22,
      lifeMax: 0.38,
      sizeMin: 2,
      sizeMax: 5.5,
      colors: GOLD,
      drag: 2.4,
      gravity: 60,
    });
    this.particles.emit({
      count: 8,
      x,
      y,
      speedMin: 100,
      speedMax: 320,
      lifeMin: 0.16,
      lifeMax: 0.3,
      sizeMin: 2,
      sizeMax: 4,
      colors: ['255,243,196', '255,255,255'],
      shape: 'spark',
      drag: 2.8,
    });
    this.particles.ring(x, y, 14, shield ? 420 : 320, shield ? 0.36 : 0.3, 8, '255,214,102');
    if (shield) this.particles.ring(x, y, 8, 200, 0.36, 5, '165,243,252');
  }

  private shieldExpiredFx(): void {
    if (this.reducedMotion) return;
    const p = this.player;
    this.particles.emit({
      count: 16,
      x: p.x,
      y: p.y,
      speedMin: 60,
      speedMax: 240,
      lifeMin: 0.18,
      lifeMax: 0.34,
      sizeMin: 2,
      sizeMax: 4.5,
      colors: GOLD,
      drag: 2.6,
      offset: p.radius * 1.6,
    });
    this.particles.ring(p.x, p.y, p.radius * SHIELD.radiusScale, 160, 0.3, 5, '255,214,102');
  }

  private emitTrail(): void {
    if (this.reducedMotion || this.calm) return;
    const p = this.player;
    const r = p.radius;
    const star = this.skin.style === 'star';
    const sparkle = star && Math.random() < 0.55;
    const boxTrail = this.skin.box?.trail;
    if (boxTrail === 'none') return;
    const fx = boxTrail ? BOX_TRAIL_FX[boxTrail] : null;
    const red = this.skin.box?.tier === 'red';
    const count = (fx?.count ?? 1) + (red ? 1 : 0);
    const wobble = boxTrail === 'wobble' || boxTrail === 'ribbon' || boxTrail === 'bolts';
    this.particles.emit({
      count,
      x: p.x + rand(-r * 0.45, r * 0.45),
      y: p.y + rand(-r * 0.2, r * 0.55),
      speedMin: 6,
      speedMax: 34,
      lifeMin: 0.26,
      lifeMax: 0.38,
      sizeMin: sparkle ? 2.8 : (fx?.size ?? 2.2) * 0.8,
      sizeMax: sparkle ? 4.6 : (fx?.size ?? 2.2) * 1.5,
      colors: sparkle ? ['255,255,255', '255,243,196'] : this.skin.trail,
      shape: sparkle ? 'sparkle' : (fx?.shape ?? 'dot'),
      drag: 2.2,
      alpha: sparkle ? 0.9 : (fx?.alpha ?? 0.7),
      biasY: fx?.biasY ?? 62,
      // Volt and a few box trail words add a zigzag (skipped with Reduce Motion, which exits above).
      biasX:
        -this.playerVx * 0.07 +
        (this.skin.style === 'volt' ? Math.sin(this.time * 26) * 26 : 0) +
        (wobble ? Math.sin(this.time * 18) * 18 : 0),
    });
  }

  private addFloater(x: number, y: number, text: string, size: number, rgb: string, life = 0.9, vy = -44): void {
    // Keep labels fully on screen even when an event happens near an edge.
    const margin = size * 2.4;
    const fx = clamp(x, margin, Math.max(margin, this.world.width - margin));
    // Drop the oldest label when the list is full.
    if (this.floaters.length >= MAX_FLOATERS) this.floaters.shift();
    // Reduce Motion and Calm Play keep the label still at full contrast.
    const move = !(this.reducedMotion || this.calm);
    this.floaters.push({ x: fx, y, vy: move ? vy : 0, text, life, maxLife: life, size, rgb });
  }

  private updateFloaters(dt: number): void {
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y += f.vy * dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------------
  // BOSS 05 BOUNCE CORE
  // ------------------------------------------------------------------------

  /** Live BOSS 05 snapshot for the HUD, renderer, bot and tests. */
  get boss5Info(): Boss5Info | null {
    const b = this.boss5;
    if (!b) return null;
    return {
      active: true,
      pips: b.pips,
      phase: b.phase,
      phasePips: b.phasePips,
      totalPips: BOSS5.totalPips,
      pipsPerPhase: BOSS5.pipsPerPhase,
      beat: b.beat,
      activeKind: b.activeKind,
      finSide: b.finSide,
      finished: b.finished,
      inPause: b.inPause,
      nextBeatAt: b.nextBeatAt,
      orbs: this.boss5Orbs.length,
      log: this.boss5Log,
    };
  }

  get boss5Active(): boolean {
    return this.boss5 !== null;
  }

  get boss5Pips(): number {
    return this.boss5?.pips ?? 0;
  }

  private logBoss(entry: Boss5LogEntry): void {
    this.boss5Log.push(entry);
  }

  private launchDueBossOrbs(): void {
    const b = this.boss5;
    if (!b) return;
    for (let i = b.launchQueue.length - 1; i >= 0; i--) {
      const q = b.launchQueue[i];
      if (this.time + 1e-9 < q.at) continue;
      b.launchQueue.splice(i, 1);
      const orb: Boss5Orb = {
        id: this.nextBossOrbId++,
        volleyId: q.volleyId,
        beat: q.beat,
        phase: q.phase,
        x: this.world.width / 2,
        y: BOSS5.orbLaunchY,
        vx: q.vx,
        vy: q.vy,
        radius: BOSS5.orbRadius,
        bounces: 0,
      };
      this.boss5Orbs.push(orb);
      b.volleyLaunched++;
      this.logBoss({
        t: this.time,
        event: 'orb-launch',
        phase: b.phase + 1,
        beat: q.beat + 1,
        volleyId: q.volleyId,
        orbId: orb.id,
        x: orb.x,
        y: orb.y,
        vx: orb.vx,
        vy: orb.vy,
        side: q.vx >= 0 ? 'right' : 'left',
      });
    }
  }

  private spawnBossBeat(): void {
    const b = this.boss5;
    if (!b || b.finished) return;
    const phaseDef = BOSS5_PHASES[b.phase];
    const kind = boss5BeatKind(b.beat);
    const H = this.world.height;
    const W = this.world.width;
    b.activeKind = kind;
    b.activeBeat = b.beat;
    b.activeAttempt = b.attempt;
    b.activeClean = true;
    b.activeSpawnAt = this.time;
    b.volleyTotal = 0;
    b.volleyLaunched = 0;
    b.volleyExited = 0;
    b.launchQueue.length = 0;
    if (kind === 'wall') {
      const slot = boss5WallSlot(b.beat);
      const centre = boss5GapCentre(slot, W);
      const wall = this.mechs.spawnWall('WG', [{ centre, width: phaseDef.gap }], phaseDef.wallSpeed);
      b.activeWallId = wall.id;
      b.nextBeatAt = boss5NextBeatAt(phaseDef, 'wall', this.time, H);
      this.logBoss({
        t: this.time,
        event: 'wall-spawn',
        phase: b.phase + 1,
        beat: b.beat + 1,
        attempt: b.attempt,
        wallId: wall.id,
        slot,
        centre,
        phoneCentre: boss5GapCentrePhone(centre, W),
        gap: phaseDef.gap,
        speed: phaseDef.wallSpeed,
        nextBeatAt: b.nextBeatAt,
      });
    } else {
      const side = boss5VolleySide(b.beat);
      const volleyId = this.nextBossVolleyId++;
      b.activeVolleyId = volleyId;
      b.volleyTotal = phaseDef.orbs;
      const vx = (side === 'right' ? 1 : -1) * phaseDef.orbSide;
      for (let i = 0; i < phaseDef.orbs; i++) {
        b.launchQueue.push({
          at: this.time + i * BOSS5.orbSpacing,
          vx,
          vy: phaseDef.orbDown,
          volleyId,
          beat: b.beat,
          phase: b.phase,
        });
      }
      b.nextBeatAt = boss5NextBeatAt(phaseDef, 'volley', this.time, H);
      this.logBoss({
        t: this.time,
        event: 'volley-spawn',
        phase: b.phase + 1,
        beat: b.beat + 1,
        attempt: b.attempt,
        volleyId,
        side,
        orbs: phaseDef.orbs,
        x: W / 2,
        down: phaseDef.orbDown,
        sideSpeed: phaseDef.orbSide,
        spacing: BOSS5.orbSpacing,
        nextBeatAt: b.nextBeatAt,
      });
      this.launchDueBossOrbs();
    }
  }

  private finishBossBeat(exitTime: number, missing: boolean): void {
    const b = this.boss5;
    if (!b) return;
    const kind = b.activeKind;
    if (!kind) return;
    const phaseDef = BOSS5_PHASES[b.phase];
    const H = this.world.height;
    const clean = b.activeClean && !missing;
    if (kind === 'wall') {
      this.logBoss({
        t: exitTime,
        event: 'wall-exit',
        phase: b.phase + 1,
        beat: b.beat + 1,
        attempt: b.attempt,
        wallId: b.activeWallId,
        clean,
        earned: clean,
      });
    } else {
      this.logBoss({
        t: exitTime,
        event: 'volley-exit',
        phase: b.phase + 1,
        beat: b.beat + 1,
        attempt: b.attempt,
        volleyId: b.activeVolleyId,
        orbs: b.volleyTotal,
        clean,
        earned: clean,
      });
    }
    b.activeKind = null;
    b.launchQueue.length = 0;
    b.finSide = null;
    const retryAt = Math.max(
      b.activeSpawnAt + boss5BeatIntervalFor(phaseDef, kind, H),
      exitTime + BOSS5.hazardGapSeconds,
    );
    if (!clean) {
      this.logBoss({
        t: exitTime,
        event: 'beat-fail',
        phase: b.phase + 1,
        beat: b.beat + 1,
        attempt: b.attempt,
        kind,
        pips: b.pips,
      });
      b.attempt++;
      b.nextBeatAt = retryAt;
      return;
    }
    b.pips = Math.min(BOSS5.totalPips, b.pips + 1);
    b.phasePips = Math.min(BOSS5.pipsPerPhase, b.phasePips + 1);
    b.lastPipAt = exitTime;
    b.lastPipKind = kind;
    this.logBoss({
      t: exitTime,
      event: 'pip',
      phase: b.phase + 1,
      beat: b.beat + 1,
      attempt: b.attempt,
      kind,
      pips: b.pips,
      phasePips: b.phasePips,
    });
    this.hitStop('boss');
    this.shakeWith(JUICE_PASS.shake.boss, JUICE_PASS.shake.bossMs);
    this.onEvent({ type: 'boss-pip', pips: b.pips, kind });
    if (b.phasePips >= BOSS5.pipsPerPhase) {
      if (b.phase >= BOSS5.phases - 1) {
        b.finished = true;
        b.nextBeatAt = exitTime;
        this.logBoss({ t: exitTime, event: 'boss-clear', pips: b.pips });
        this.win();
        return;
      }
      b.phase++;
      b.beat = 0;
      b.attempt = 1;
      b.phasePips = 0;
      b.inPause = true;
      b.nextBeatAt = exitTime + BOSS5.phasePauseSeconds;
      this.logBoss({
        t: exitTime,
        event: 'phase-pause',
        nextPhase: b.phase + 1,
        pause: BOSS5.phasePauseSeconds,
        pips: b.pips,
      });
      this.onEvent({ type: 'boss-phase', phase: b.phase + 1 });
      return;
    }
    b.beat++;
    b.attempt = 1;
    b.nextBeatAt = retryAt;
  }

  /** Fin cue side (0.6 s before a volley), or null when no launch cue is active. */
  private boss5CueSide(): Boss5Side | null {
    const b = this.boss5;
    if (!b || b.finished || b.inPause) return null;
    let nextBeat = b.beat;
    let nextAt = b.nextBeatAt;
    if (b.activeKind === 'wall') {
      nextBeat = b.beat + 1;
      nextAt = b.nextBeatAt;
    } else if (b.activeKind === 'volley') {
      return null;
    }
    if (nextBeat < 0 || nextBeat >= BOSS5.beatsPerPhase) return null;
    if (boss5BeatKind(nextBeat) !== 'volley') return null;
    if (this.time < nextAt - BOSS5.finCueSeconds - 1e-9) return null;
    return boss5VolleySide(nextBeat);
  }

  private updateBoss5(dt: number): void {
    const b = this.boss5;
    if (!b || b.finished) return;
    if (this.mode !== 'running') return;
    const W = this.world.width;
    const H = this.world.height;

    // Orb launches and flight. Orbs bounce off the side margins at full speed.
    this.launchDueBossOrbs();
    for (let i = this.boss5Orbs.length - 1; i >= 0; i--) {
      const orb = this.boss5Orbs[i];
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      const lo = BOSS5.orbBounceMargin;
      const hi = W - BOSS5.orbBounceMargin;
      if (orb.x <= lo && orb.vx < 0) {
        orb.x = lo;
        orb.vx = Math.abs(orb.vx);
        orb.bounces++;
        this.logBoss({ t: this.time, event: 'orb-bounce', side: 'left', orbId: orb.id, x: orb.x, vx: orb.vx });
      } else if (orb.x >= hi && orb.vx > 0) {
        orb.x = hi;
        orb.vx = -Math.abs(orb.vx);
        orb.bounces++;
        this.logBoss({ t: this.time, event: 'orb-bounce', side: 'right', orbId: orb.id, x: orb.x, vx: orb.vx });
      }
      orb.x = clamp(orb.x, lo, hi);
      if (orb.y > H + BOSS5.orbExitPad) {
        this.logBoss({
          t: this.time,
          event: 'orb-exit',
          orbId: orb.id,
          volleyId: orb.volleyId,
          phase: orb.phase + 1,
          x: orb.x,
          y: orb.y,
        });
        this.boss5Orbs.splice(i, 1);
        b.volleyExited++;
      }
    }

    // Active wall leaves the bottom edge (top edge passes H) or a volley clears.
    if (b.activeKind === 'wall') {
      const wall = this.mechs.walls.find((w) => w.id === b.activeWallId);
      if (!wall) {
        this.finishBossBeat(this.time, true);
      } else if (wall.y - wall.h / 2 >= H) {
        const idx = this.mechs.walls.indexOf(wall);
        if (idx >= 0) this.mechs.walls.splice(idx, 1);
        this.finishBossBeat(this.time, false);
      }
    } else if (b.activeKind === 'volley') {
      if (b.volleyLaunched >= b.volleyTotal && b.launchQueue.length === 0 && this.boss5Orbs.length === 0) {
        this.finishBossBeat(this.time, false);
      }
    }
    if (b.finished) return;

    if (b.inPause && this.time + 1e-9 >= b.nextBeatAt) b.inPause = false;

    // Spawn the next beat only after the previous hazard has fully left the bottom edge.
    if (b.activeKind === null && !b.inPause && this.time + 1e-9 >= b.nextBeatAt) {
      if (this.boss5Orbs.length === 0 && b.launchQueue.length === 0 && this.mechs.walls.length === 0) {
        this.spawnBossBeat();
      } else {
        // Safety net: never share a frame with the previous hazard.
        b.nextBeatAt = this.time + 0.001;
        this.logBoss({ t: this.time, event: 'spawn-deferred' });
      }
    }

    // Core fin cue: static colour 0.6 s before a volley; reset at phase start / after launch.
    const cue = this.boss5CueSide();
    if (cue !== b.finSide) {
      b.finSide = cue;
      this.logBoss({
        t: this.time,
        event: cue ? 'fin-on' : 'fin-off',
        side: cue ?? '',
        nextBeatAt: b.nextBeatAt,
        volleyIn: cue ? Math.max(0, b.nextBeatAt - this.time) : 0,
      });
    }

    // Coder invariant: no frame has a wall and an orb on screen together.
    if (this.mechs.walls.length > 0 && (this.boss5Orbs.length > 0 || b.launchQueue.length > 0)) {
      this.logBoss({
        t: this.time,
        event: 'invariant-overlap',
        wallId: this.mechs.walls[0].id,
        orbs: this.boss5Orbs.length,
        queued: b.launchQueue.length,
      });
    }
  }
}
