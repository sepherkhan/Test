/** Shared types for NEON DODGE. */

export type GameScreen =
  | 'launch'
  | 'menu'
  | 'playing'
  | 'paused'
  | 'gameover'
  | 'shop'
  | 'leaderboard'
  | 'levels'
  | 'infinite'
  | 'intro'
  | 'settings'
  | 'clear'
  | 'fail'
  | 'practice-result'
  | 'practice-review'
  | 'chain-countdown'
  | 'chain-result'
  | 'achievements'
  | 'badges'
  | 'daily'
  | 'daily-result'
  | 'season'
  | 'duel-lobby'
  | 'duel-start'
  | 'duel-challenge'
  | 'duel-setter-result'
  | 'duel-run'
  | 'duel-paused'
  | 'duel-win'
  | 'duel-loss'
  | 'duel-draw'
  | 'duel-bad'
  | 'quick'
  | 'loot'
  | 'collection';

export type ObstacleKind = 'block' | 'pillar' | 'slab' | 'drifter';

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  /** Centre position in world units. */
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  /** Free-running phase for subtle visual variation. */
  phase: number;
  /** Set once the hazard has passed the player, so each near miss counts only once. */
  nearMissed?: boolean;
  /** False for drifting walls, which leave the field instead of bouncing. */
  bounce?: boolean;
  /** Free hazard (SG, PR, FS, DS): sped up by Speed Zones. */
  free?: boolean;
}

export type PickupKind = 'shield' | 'bonus';

/** The six power-up tokens. */export type PowerKind = 'slow' | 'ghost' | 'magnet' | 'double' | 'aegis' | 'bomb';

/** Timed power slots. Bomb and Aegis are instant and never take a slot. */
export type PowerSlot = 'slow' | 'ghost' | 'magnet' | 'double';

export interface PowerToken {
  id: number;
  kind: PowerKind;
  x: number;
  y: number;
  vy: number;
  radius: number;
  phase: number;
}

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vy: number;
  radius: number;
  phase: number;
}

export type ParticleShape = 'dot' | 'spark' | 'shard' | 'ring' | 'confetti' | 'sparkle';

export interface Particle {
  shape: ParticleShape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  grow: number;
  drag: number;
  gravity: number;
  alpha: number;
  rot: number;
  vr: number;
  width: number;
  /** Pre-built `r, g, b` string, used with rgba(). */
  rgb: string;
  /** Pre-built `rgb(...)` fill string. */
  fill: string;
}

export interface Floater {
  x: number;
  y: number;
  vy: number;
  text: string;
  life: number;
  maxLife: number;
  size: number;
  rgb: string;
}

/** Star score pop: starts above the star, rises, and fades. */
export interface StarPop {
  x: number;
  y: number;
  startAbove: number;
  rise: number;
  vy: number;
  text: string;
  rgb: string;
  size: number;
  life: number;
  maxLife: number;
}

/** One-shot glow (local blue shield glow or whole-screen bomb glow). Opacity never exceeds 0.18. */
export interface JuiceGlow {
  kind: 'local' | 'screen';
  x: number;
  y: number;
  rgb: string;
  peak: number;
  up: number;
  down: number;
  age: number;
}

/** One orb trail node. The newest is brightest (0.22), the oldest faintest (0.06). */
export interface ComboTrailNode {
  x: number;
  y: number;
  alpha: number;
}

/** The slice of player state the renderer needs. */
export interface PlayerView {
  x: number;
  y: number;
  radius: number;
  vx: number;
  tilt: number;
  pulse: number;
  alive: boolean;
}

/** Normalised control input for one simulation step. */
export interface ControlState {
  /** -1 (left) to 1 (right) from keys or on-screen pads. */
  axis: number;
  /** World-space X the player should follow while dragging. */
  dragTargetX: number | null;
  /** True when the orb must jump straight to dragTargetX (grab, fast move, big jump). */
  snap: boolean;
  /** Ball move-speed multiplier from the settings slider (0.5..1.5). Input feel only. */
  speedScale?: number;
  /** Long press on the playfield (>= 350 ms): hold-to-slow only, never pause or kill. */
  holdSlow?: boolean;
}

export type GameEvent =
  | { type: 'pickup'; kind: PickupKind }
  | { type: 'smash' }
  | { type: 'shield-end' }
  | { type: 'levelup'; level: number; name: string; multiplier: number }
  | { type: 'milestone'; value: number }
  | { type: 'near-miss'; combo: number }
  | { type: 'dodge' }
  | { type: 'fever' }
  | { type: 'power'; kind: PowerKind; duration: number }
  | { type: 'power-end'; kind: PowerKind }
  | { type: 'ghost-pass'; count: number }
  | { type: 'bomb'; cleared: number; points: number }
  | { type: 'banner'; text: string }
  | { type: 'gauntlet'; wave: number }
  | { type: 'boss-pip'; pips: number; kind: 'wall' | 'volley' }
  | { type: 'boss-phase'; phase: number }
  | { type: 'win' }
  | { type: 'death' };

/** Where the sparks of a run came from. */
export interface SparksBreakdown {
  score: number;
  smash: number;
  best: number;
  daily: number;
}

export interface RunResult {
  score: number;
  best: number;
  time: number;
  /** Level reached (1 to 6). */
  level: number;
  isRecord: boolean;
  /** Sparks earned during this run (already capped). */
  sparks: number;
  breakdown: SparksBreakdown;
  /** How far this run beat the stored best (0 when it did not). */
  overBest: number;
}
