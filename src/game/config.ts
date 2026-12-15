/** Gameplay tuning constants. World units: the playfield is always 1000 units tall. */

export const WORLD_HEIGHT = 1000;

export const PLAYER = {
  /** Drawn orb radius. The hitbox is smaller (see hitRadius). */
  radius: 24,
  /** True collision radius. The drawn orb is bigger, so near misses feel fair. */
  hitRadius: 17,
  /** Hazards are treated this much smaller on every side for collisions. */
  hazardInset: 2.5,
  sidePadding: 14,
  /** Default distance of the orb centre from the bottom edge (world units). */
  restOffset: 150,
  /** On-screen pad speed in world units per second (full speed on the next frame). */
  padSpeed: 900,
  /** Exponential follow rate for drag steering: x += (target - x) * (1 - exp(-k*dt)). */
  dragFollow: 30,
  /** Ignore drag target changes smaller than this (world units). */
  dragDeadZone: 4,
  /** Pad dead zone in world units (the pad must travel this far before it steers). */
  padDeadZone: 6,
  /** Keep a pad direction this long after release so a quick tap latches. */
  padHysteresis: 0.01,
  /** Snap the orb to the finger when one move is larger than this (world units). */
  snapDistance: 180,
  /** Snap when the finger moves faster than this (world units per second). */
  snapSpeed: 2500,
  /** Snap for this long after grabbing the field (seconds). */
  grabSnap: 0.1,
  /** Fade the pads out when a drag point is this close to the orb (world units). */
  padFadeDistance: 150,
  /** Pickup reach: hitRadius + pickup radius + this. */
  pickupBonus: 6,
  /** Invulnerability after a shield smash (seconds). */
  smashGrace: 0.6,
  /** Invulnerability at run start and after resume (seconds). */
  mercy: 0.25,
  trailInterval: 0.03,
} as const;

export const SHIELD = {
  duration: 7.5,
  radiusScale: 1.9,
  /** Seconds left when the shield starts to blink. */
  expireWarn: 1.6,
} as const;

export const PICKUP = {
  radius: 27,
  speedBase: 150,
  speedPerSecond: 1.1,
  speedMax: 225,
} as const;

export const SCORING = {
  baseRate: 12,
  ratePerLevel: 2.5,
  bonusPoints: 250,
  smashPoints: 25,
  /** Seconds of survival per difficulty level. */
  levelSeconds: 11,
} as const;

export const TUNING = {
  /** Falling speed: speedBase + speedGrowth * t, capped at speedMax. */
  speedBase: 265,
  speedGrowth: 7.4,
  speedMax: 730,
  /** Spawn interval: intervalBase - intervalDrop * t, clamped to intervalMin. */
  intervalBase: 1.2,
  intervalDrop: 0.0142,
  intervalMin: 0.5,
  intervalJitterMin: 0.9,
  intervalJitterMax: 1.16,
  firstSpawnDelay: 0.6,
  /** Minimum clear corridor between two hazards that arrive together. */
  minCorridor: 150,
  firstBonusDelay: 6.5,
  bonusGapMin: 8.5,
  bonusGapMax: 13,
  firstShieldDelay: 13,
  shieldGapMin: 15,
  shieldGapMax: 22,
  /** Seconds between the fatal hit and the game over screen. */
  deathDuration: 0.9,
  /** "3, 2, 1" countdown shown when resuming from pause. */
  resumeCountdown: 1.35,
  maxParticles: 460,
} as const;

/** Shop economy: sparks earned per run. No real money — sparks come only from playing. */
export const SHOP = {
  /** 2 sparks per 100 score: floor(score / 50) * 1. */
  sparksPer50Score: 1,
  sparksPerSmash: 3,
  sparksPerRecord: 10,
  /** First completed run of each day. */
  sparksPerDay: 5,
  /** Hard cap per run. */
  sparksCap: 150,
  /** Runs under this score pay nothing. */
  minScoreForSparks: 100,
} as const;

/** Juice tuning. Every timed effect stays at or under 400 ms. */
export const JUICE = {
  milestoneEvery: 500,
  milestoneParticles: 12,
  milestoneParticleLife: 0.3,
  milestoneTextLife: 0.4,
  milestoneTextSize: 84,
  /** Horizontal gap between hitboxes (world units) that counts as a near miss. */
  nearMissGapMin: 25,
  nearMissGapMax: 45,
  nearMissBonus: 2,
  nearMissSparks: 7,
  /** Near misses needed inside the window to start a fever. */
  feverNearMisses: 8,
  /** Seconds that near misses are counted for. */
  feverWindow: 12,
  /** Seconds the fever score window lasts. It always ends on its own. */
  feverDuration: 4,
  feverMultiplier: 2,
  confettiCount: 40,
  confettiLife: 0.38,
  smashConfettiCount: 24,
  smashConfettiLifeMin: 0.26,
  smashConfettiLifeMax: 0.4,
  edgeGlowPerLevel: 0.07,
  edgeGlowMax: 0.45,
  scorePopScale: 1.18,
  scorePopMs: 180,
} as const;

export const STORAGE_KEYS = {
  best: 'neondodge.best.v1',
  sound: 'neondodge.sound.v1',
  coins: 'neonDodge.coins',
  skins: 'neonDodge.skins',
  skin: 'neonDodge.skin',
  theme: 'neonDodge.theme',
  /** Local date (YYYY-MM-DD) of the last run that paid the daily bonus. */
  daily: 'neonDodge.daily',
  /** True once the first-run drag hint has been shown. */
  hintShown: 'neonDodge.hintShown',
} as const;
