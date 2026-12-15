/** Shared types for NEON DODGE. */

export type GameScreen = 'menu' | 'playing' | 'paused' | 'gameover' | 'shop';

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
}

export type PickupKind = 'shield' | 'bonus';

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
}

export type GameEvent =
  | { type: 'pickup'; kind: PickupKind }
  | { type: 'smash' }
  | { type: 'shield-end' }
  | { type: 'levelup'; level: number }
  | { type: 'milestone'; value: number }
  | { type: 'near-miss' }
  | { type: 'fever' }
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
  isRecord: boolean;
  /** Sparks earned during this run (already capped). */
  sparks: number;
  breakdown: SparksBreakdown;
  /** How far this run beat the stored best (0 when it did not). */
  overBest: number;
}
