/** Gameplay tuning constants. World units: the playfield is always 1000 units tall. */

export const WORLD_HEIGHT = 1000;

export const PLAYER = {
  radius: 24,
  /** Hitbox scale. The collision circle is a little smaller than the art, so near misses feel fair. */
  hitScale: 0.8,
  sidePadding: 14,
  /** Default distance of the orb centre from the bottom edge (world units). */
  restOffset: 150,
  /** Seconds to cross the full playfield width with keyboard or buttons. */
  crossSeconds: 0.8,
  /** On-screen buttons steer slightly faster than keys. */
  buttonBoost: 1.12,
  /** Exponential follow rate while dragging (higher is snappier). */
  dragFollow: 28,
  trailInterval: 0.03,
} as const;

export const SHIELD = {
  duration: 7.5,
  /** Longest possible shield when boosted by fever (1.5x). */
  maxDuration: 11.25,
  radiusScale: 1.9,
  /** Seconds left when the shield starts to blink. */
  expireWarn: 1.6,
} as const;

export const PICKUP = {
  radius: 27,
  grabScale: 0.94,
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
  sparksPer100Score: 1,
  sparksPerSmash: 2,
  sparksPerRecord: 5,
} as const;

/** Juice tuning. Every timed effect stays at or under 400 ms, except the milestone text and the fever glow. */
export const JUICE = {
  milestoneEvery: 500,
  milestoneTextSize: 84,
  milestoneTextLife: 1.05,
  /** Horizontal gap between hitboxes (world units) that counts as a near miss. */
  nearMissGapMin: 25,
  nearMissGapMax: 45,
  nearMissBonus: 2,
  nearMissSparks: 7,
  /** Seconds between two pickups that start a fever. */
  feverWindow: 6,
  /** Seconds that pickups stay boosted after a fever starts. */
  feverDuration: 8,
  feverMultiplier: 1.5,
  feverGlowSeconds: 0.8,
  confettiCount: 24,
  confettiLifeMin: 0.28,
  confettiLifeMax: 0.4,
  smashConfettiCount: 24,
  smashConfettiLifeMin: 0.26,
  smashConfettiLifeMax: 0.4,
  edgeGlowPerLevel: 0.07,
  edgeGlowMax: 0.45,
} as const;

export const STORAGE_KEYS = {
  best: 'neondodge.best.v1',
  sound: 'neondodge.sound.v1',
  coins: 'neonDodge.coins',
  skins: 'neonDodge.skins',
  skin: 'neonDodge.skin',
  theme: 'neonDodge.theme',
} as const;
