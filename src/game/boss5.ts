/**
 * BOSS 05 — BOUNCE CORE (level 75).
 *
 * Data, deterministic beat schedule, save helpers and geometry for the boss.
 * The engine owns the live wall/orb entities; everything here is DOM-free so
 * tests and the bot can check the exact timing log without a browser.
 */

import { readBool, readNumber, writeBool, writeNumber } from './storage';

export const BOSS5 = {
  level: 75,
  id: 'bounce-core',
  index: 5,
  nameEn: 'BOUNCE CORE',
  nameZh: '反弹核心',
  theme: '#FF3EA5',
  totalPips: 48,
  phases: 3,
  pipsPerPhase: 16,
  beatsPerPhase: 16,
  wallsPerPhase: 8,
  volleysPerPhase: 8,
  /** Phone content width used by the brief; gap centres are relative to it. */
  contentWidthPhone: 319,
  /** Gap centres in phone px relative to the 319 px content. */
  gapCentres: { A: 108, B: 160, C: 212 } as const,
  /** Fixed 8-wall gap cycle per phase. No random choice. */
  gapCycle: ['B', 'C', 'B', 'A', 'B', 'C', 'B', 'A'] as const,
  gapFloor: 128,
  minGap: 160,
  /** Live L75 wall-speed cap (levels.ts LEVEL_SPEED_CAP). */
  liveSpeedCap: 1400,
  /** Brief ceiling (all boss speeds stay at or below this too). */
  specSpeedCap: 1068,
  wallH: 44,
  wallSpawnY: -46,
  orbRadius: 14,
  orbDiameter: 28,
  orbOutline: 2,
  orbFill: '#FF3EA5',
  orbOutlineColor: '#F4F1FF',
  orbLaunchY: -14,
  orbExitPad: 14,
  orbBounceMargin: 14,
  orbSpacing: 0.24,
  trailLength: 24,
  trailAlpha: 0.35,
  finCueSeconds: 0.6,
  finOn: '#FF3EA5',
  finOff: '#2B2456',
  phasePauseSeconds: 1.0,
  /** Small safety gap so the next hazard never shares a frame with the last one. */
  hazardGapSeconds: 0.05,
  hud: {
    phoneBarW: 240,
    phoneBarH: 12,
    ipadBarW: 480,
    ipadBarH: 16,
    pipW: 4,
    pipH: 10,
    pipGap: 1,
    groupGap: 8,
    backing: '#14102E',
    border: '#A9A3C9',
    remaining: '#FF3EA5',
    lost: '#2B2456',
    nameColor: '#F4F1FF',
    phaseColor: '#A9A3C9',
    nameSize: 14,
    phaseSize: 12,
  },
  /** Live iPad render scale (phone content 319 px x 2.16 = 689 px). */
  ipadScale: 2.16,
} as const;

export type Boss5GapSlot = 'A' | 'B' | 'C';
export type Boss5BeatKind = 'wall' | 'volley';
export type Boss5Side = 'left' | 'right';

export interface Boss5PhaseDef {
  phase: 1 | 2 | 3;
  pips: 16;
  wallSpeed: number;
  gap: number;
  beatInterval: number;
  orbs: number;
  orbDown: number;
  orbSide: number;
}

/** Phase table, copied from the brief. Speeds never ramp at runtime. */
export const BOSS5_PHASES: readonly Boss5PhaseDef[] = Object.freeze([
  { phase: 1, pips: 16, wallSpeed: 900, gap: 176, beatInterval: 1.9, orbs: 1, orbDown: 600, orbSide: 300 },
  { phase: 2, pips: 16, wallSpeed: 980, gap: 168, beatInterval: 1.8, orbs: 2, orbDown: 640, orbSide: 340 },
  { phase: 3, pips: 16, wallSpeed: 1060, gap: 160, beatInterval: 1.7, orbs: 3, orbDown: 680, orbSide: 380 },
]);

export interface Boss5Orb {
  id: number;
  volleyId: number;
  beat: number;
  phase: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  bounces: number;
}

export interface Boss5LogEntry {
  t: number;
  event: string;
  [key: string]: number | string | boolean | undefined;
}

export interface Boss5Info {
  active: boolean;
  pips: number;
  phase: number;
  phasePips: number;
  totalPips: number;
  pipsPerPhase: number;
  beat: number;
  activeKind: Boss5BeatKind | null;
  finSide: Boss5Side | null;
  finished: boolean;
  inPause: boolean;
  nextBeatAt: number;
  orbs: number;
  log: Boss5LogEntry[];
}

export type Boss5Event = { type: 'boss-pip'; pips: number; kind: Boss5BeatKind } | { type: 'boss-phase'; phase: number };

export interface Boss5SaveKeys {
  intro: 'nd.boss5Intro';
  best: 'nd.boss5Best';
}

/** The ONLY two new storage keys for BOSS 05. */
export const BOSS5_SAVE_KEYS: Boss5SaveKeys = Object.freeze({
  intro: 'nd.boss5Intro',
  best: 'nd.boss5Best',
});

/** Beat order in a phase: wall, volley, wall, volley (8 of each). */
export function boss5BeatKind(beatInPhase: number): Boss5BeatKind {
  return beatInPhase % 2 === 0 ? 'wall' : 'volley';
}

/** Wall number in the phase (0..7) for a wall beat. */
export function boss5WallIndex(beatInPhase: number): number {
  return Math.floor(beatInPhase / 2);
}

/** Volley number in the phase (0..7) for a volley beat. */
export function boss5VolleyIndex(beatInPhase: number): number {
  return Math.floor((beatInPhase - 1) / 2);
}

/** Fixed gap slot for a wall beat: B, C, B, A, B, C, B, A. */
export function boss5WallSlot(beatInPhase: number): Boss5GapSlot {
  const idx = boss5WallIndex(beatInPhase);
  return BOSS5.gapCycle[((idx % 8) + 8) % 8];
}

/** First volley of each phase goes right; direction flips each volley. */
export function boss5VolleySide(beatInPhase: number): Boss5Side {
  return boss5VolleyIndex(beatInPhase) % 2 === 0 ? 'right' : 'left';
}

/**
 * The brief gives gap centres in phone px inside a 319 px content width.
 * Campaign worlds are a fixed 1000 units wide, so the 319 px content is
 * centred in the world and the centres keep the exact 52 px / 104 px steps.
 */
export function boss5ContentOffset(worldW = 1000): number {
  return (worldW - BOSS5.contentWidthPhone) / 2;
}

export function boss5GapCentre(slot: Boss5GapSlot, worldW = 1000): number {
  return boss5ContentOffset(worldW) + BOSS5.gapCentres[slot];
}

/** World-px gap centre converted back to the brief's 319 px content space. */
export function boss5GapCentrePhone(centre: number, worldW = 1000): number {
  return centre - boss5ContentOffset(worldW);
}

/** Gap edge margin inside the 319 px content, checked against the 20 px rule. */
export function boss5GapEdgeMargins(slot: Boss5GapSlot, gap: number): { left: number; right: number } {
  const c = BOSS5.gapCentres[slot];
  return { left: c - gap / 2, right: BOSS5.contentWidthPhone - (c + gap / 2) };
}

/** Time for a full wall to leave the bottom edge, in seconds. */
export function boss5WallTravelSeconds(phase: Boss5PhaseDef, worldH = 1000): number {
  const spawnY = BOSS5.wallSpawnY;
  const exitY = worldH + BOSS5.wallH / 2;
  return (exitY - spawnY) / phase.wallSpeed;
}

/** Time from the volley start until the last orb leaves the bottom edge. */
export function boss5VolleyTravelSeconds(phase: Boss5PhaseDef, worldH = 1000): number {
  const lastLaunch = (phase.orbs - 1) * BOSS5.orbSpacing;
  const travel = (worldH + BOSS5.orbExitPad - BOSS5.orbLaunchY) / phase.orbDown;
  return lastLaunch + travel;
}

/**
 * Beat interval actually used for a beat. It is the table interval, raised
 * only when the current volley/wall cannot leave before the next beat.
 */
export function boss5BeatIntervalFor(phase: Boss5PhaseDef, kind: Boss5BeatKind, worldH = 1000): number {
  const travel = kind === 'wall' ? boss5WallTravelSeconds(phase, worldH) : boss5VolleyTravelSeconds(phase, worldH);
  return Math.max(phase.beatInterval, travel + BOSS5.hazardGapSeconds);
}

/** Absolute time of the next beat, from this beat's spawn time. */
export function boss5NextBeatAt(phase: Boss5PhaseDef, kind: Boss5BeatKind, spawnTime: number, worldH = 1000): number {
  return spawnTime + boss5BeatIntervalFor(phase, kind, worldH);
}

/** Orb x after a full-speed reflection between x = 14 and x = W - 14. */
export function boss5OrbXAt(x: number, vx: number, radius: number, dt: number, worldW = 1000): number {
  const lo = BOSS5.orbBounceMargin;
  const hi = worldW - BOSS5.orbBounceMargin;
  const span = hi - lo;
  if (span <= 0) return lo;
  // Reflect as a triangle wave. Radius is not part of the centre bounds.
  const raw = x + vx * dt - lo;
  const period = 2 * span;
  let m = raw % period;
  if (m < 0) m += period;
  if (m > span) m = period - m;
  void radius;
  return lo + m;
}

/** Expected clean-fight duration (phase beats + two 1.0 s phase pauses). */
export function boss5ExpectedDuration(worldH = 1000): number {
  let total = 0;
  for (let p = 0; p < BOSS5_PHASES.length; p++) {
    const phase = BOSS5_PHASES[p];
    const wallStep = boss5BeatIntervalFor(phase, 'wall', worldH);
    const volleyStep = boss5BeatIntervalFor(phase, 'volley', worldH);
    // 8 wall beats and 8 volley beats; the last beat ends at its exit time.
    const spawnAt: number[] = [];
    let t = 0;
    for (let beat = 0; beat < BOSS5.beatsPerPhase; beat++) {
      spawnAt.push(t);
      const kind = boss5BeatKind(beat);
      t = t + (kind === 'wall' ? wallStep : volleyStep);
    }
    const lastSpawn = spawnAt[spawnAt.length - 1];
    const lastTravel =
      boss5BeatKind(BOSS5.beatsPerPhase - 1) === 'wall'
        ? boss5WallTravelSeconds(phase, worldH)
        : boss5VolleyTravelSeconds(phase, worldH);
    total += lastSpawn + lastTravel;
    if (p < BOSS5_PHASES.length - 1) total += BOSS5.phasePauseSeconds;
  }
  return total;
}

/* -------------------------------------------------------------------------- */
/* Save helpers (reuse the live storage helpers, safe in private mode)        */
/* -------------------------------------------------------------------------- */

/** True once the intro card has been shown (nd.boss5Intro). */
export function readBoss5IntroSeen(): boolean {
  return readBool(BOSS5_SAVE_KEYS.intro, false);
}

/** Set nd.boss5Intro after the intro card shows. Returns true if it changed. */
export function markBoss5IntroSeen(): boolean {
  if (readBoss5IntroSeen()) return false;
  writeBool(BOSS5_SAVE_KEYS.intro, true);
  return true;
}

/** Highest pips earned at fight end, 0..48 (nd.boss5Best). */
export function readBoss5Best(): number {
  const raw = readNumber(BOSS5_SAVE_KEYS.best, 0);
  return Math.max(0, Math.min(BOSS5.totalPips, Math.floor(raw)));
}

/** Record fight-end pips. The stored best only rises; returns the stored value. */
export function recordBoss5Best(pips: number): number {
  const cur = readBoss5Best();
  const n = Number.isFinite(pips) ? Math.max(0, Math.min(BOSS5.totalPips, Math.floor(pips))) : 0;
  if (n <= cur) return cur;
  writeNumber(BOSS5_SAVE_KEYS.best, n);
  return n;
}
