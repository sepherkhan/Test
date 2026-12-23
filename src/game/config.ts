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
} as const;

/**
 * Difficulty surge. Speed and spawn interval follow one curve:
 * p = (1 - (1 - clamp(t/120))^1.7) * clamp(t/20), then a slower surge to 240 s and a soft cap.
 */
export const DIFFICULTY = {
  rampSeconds: 120,
  warmupSeconds: 20,
  rampPower: 1.7,
  speedStart: 320,
  speedGain: 640,
  intervalStart: 1.1,
  intervalDrop: 0.48,
  surgeSeconds: 120,
  speedSurge: 960,
  speedSurgeGain: 80,
  intervalSurge: 0.62,
  intervalSurgeDrop: 0.12,
  speedCap: 1040,
  intervalCap: 0.5,
  /** DEEP REDLINE (240 s and later): slow climb to 1400 and a 0.36 s spawn floor. */
  deepStart: 240,
  deepSpeedGain: 0.4,
  deepSpeedCap: 1400,
  deepIntervalBase: 0.5,
  deepIntervalDecay: 0.996,
  deepIntervalFloor: 0.36,
  /** Hard limit of hazards on screen at once. */
  maxHazards: 7,
} as const;

/** Level thresholds and score multipliers. */
export const LEVELS = [
  { level: 1, name: 'WARM UP', at: 0, multiplier: 1.0 },
  { level: 2, name: 'HEAT', at: 30, multiplier: 1.2 },
  { level: 3, name: 'SURGE', at: 75, multiplier: 1.5 },
  { level: 4, name: 'OVERDRIVE', at: 120, multiplier: 1.8 },
  { level: 5, name: 'MELTDOWN', at: 165, multiplier: 2.2 },
  { level: 6, name: 'REDLINE', at: 210, multiplier: 2.6 },
  { level: 7, name: 'DEEP REDLINE', at: 240, multiplier: 2.6 },
] as const;

/** Power-up tokens and their effects. */
const POWER_RADIUS = 24;
const POWER_HALO_SCALE = 2.1;
export const POWER = {
  firstDelay: 12,
  gapMin: 20,
  gapMax: 26,
  fallSpeed: 180,
  /**
   * Distance from the orb centre that collects a token. This equals the drawn orb
   * radius plus the outer glow radius (24 + 24 x 2.1 = 74), so touching the glow with
   * the orb edge collects the token.
   */
  reach: Math.round(PLAYER.radius + POWER_RADIUS * POWER_HALO_SCALE),
  radius: POWER_RADIUS,
  /** Power-token glow radius as a multiple of the token radius. */
  haloScale: POWER_HALO_SCALE,
  slowDuration: 5,
  slowFactor: 0.6,
  ghostDuration: 4,
  magnetDuration: 6,
  magnetRadius: 220,
  magnetSpeed: 260,
  doubleDuration: 8,
  doubleMultiplier: 2,
  /** Extra shield charges granted by one Aegis token (one active + one extra = 2). */
  aegisCharges: 1,
  bombPoints: 10,
  bombMaxPoints: 100,
  /** Seconds before the other protective power may start. */
  lockSeconds: 2,
  /** Seconds left when a pill starts to blink. */
  warnSeconds: 1.5,
  // Six kinds only; the removed ice power's 9 points are spread into the rest.
  weights: { slow: 19, ghost: 14, magnet: 24, double: 30, aegis: 6, bomb: 7 },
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
  /** Score sparks: floor(score / 18), still capped at sparksCap. */
  scoreDivisor: 18,
  sparksPerSmash: 3,
  sparksPerRecord: 10,
  /** First completed run of each day. */
  sparksPerDay: 5,
  /** Hard cap per run. */
  sparksCap: 150,
  /** Runs under this score pay nothing. */
  minScoreForSparks: 100,
} as const;

/** Combo presentation tuning. Presentation only: no score or reward changes. */
export const COMBO = {
  tiers: [
    { min: 1, color: '#35F2FF', rgb: '53,242,255' },
    { min: 3, color: '#FFD34D', rgb: '255,211,77' },
    { min: 5, color: '#FF9F43', rgb: '255,159,67' },
    { min: 8, color: '#FF3EA5', rgb: '255,62,165' },
    { min: 12, color: '#B388FF', rgb: '179,136,255' },
  ],
  idleSeconds: 4.0,
  maxTrailNodes: 6,
  trailAlphaNear: 0.22,
  trailAlphaFar: 0.06,
} as const;

/** Tier 1..5 for a combo count, or 0 when the combo is inactive. */
export function comboTier(combo: number): number {
  if (!(combo > 0)) return 0;
  let tier = 1;
  for (let i = 0; i < COMBO.tiers.length; i++) {
    if (combo >= COMBO.tiers[i].min) tier = i + 1;
  }
  return tier;
}

/** Feel and reward layer: presentation-only timings, radii, counts and colours. */
export const FEEL = {
  maxScreenGlow: 0.18,
  maxScreenGlowsPerSecond: 3,
  star: {
    r0: 10,
    r1: 44,
    ms: 220,
    width: 5,
    rgb: '255,211,77',
    rmMs: 220,
  },
  starSparks: 8,
  starPopStartAbove: 36,
  starPopRise: 44,
  starPopMs: 400,
  starPopCap: 6,
  nearMiss: {
    r0: 12,
    r1: 36,
    ms: 180,
    width: 4,
    rgb: '53,242,255',
    rmMs: 180,
  },
  nearMissSparks: 4,
  shieldHit: {
    r0: 28,
    r1: 84,
    ms: 320,
    width: 6,
    rgb: '88,166,255',
    rmMs: 240,
  },
  shieldShards: 10,
  shieldGlow: { peak: 0.18, upMs: 150, downMs: 200, rgb: '88,166,255' },
  shieldFreezeMs: 40,
  shieldShake: 4,
  shieldShakeMs: 140,
  powerRing: { r0: 12, r1: 56, ms: 240, width: 5, rmMs: 240 },
  powerSparks: 8,
  powerFreezeMs: 30,
  bomb: {
    r0: 24,
    r1: 220,
    ms: 400,
    width: 7,
    rgb: '255,90,54',
    rmMs: 260,
  },
  bombSparks: 24,
  bombGlow: { peak: 0.18, upMs: 150, downMs: 200, rgb: '255,159,67' },
  bombFreezeMs: 60,
  bombShake: 6,
  bombShakeMs: 160,
  clear: {
    ms: 1250,
    ms3: 1500,
    dimMs: 250,
    ringR0: 36,
    ringR1: 160,
    ringMs: 400,
    rmRingMs: 220,
    confettiDesktop: 32,
    confettiMobile: 16,
    confetti3Desktop: 40,
    confetti3Mobile: 20,
  },
  gameover: {
    ms: 1100,
    freezeMs: 55,
    shake: 4,
    shakeMs: 140,
    ringR0: 24,
    ringR1: 140,
    ringMs: 400,
    rmRingMs: 220,
    shards: 16,
    dimMs: 250,
    panelMs: 300,
    rollMs: 950,
  },
} as const;

/** Legacy juice tuning kept for the existing effects. */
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
  /** Seconds without a near miss before the legacy near-miss counter resets. */
  comboWindow: 4,
  /** Level-up ring flash on the orb. */
  levelFlash: 0.35,
} as const;

export const STORAGE_KEYS = {
  /** One versioned save object: best, sparks, skins, selected skin/theme, sound, daily dates. */
  save: 'neonDodge.save',
  /** Last known-good copy of the save object, written before the main key. */
  saveBackup: 'neonDodge.save.backup',
  /** Raw text of an unreadable save, kept before anything can overwrite it. */
  saveUnreadable: 'neonDodge.save.unreadable',
  /** Pending one-time "New season. Track reset." notice on Daily Hub. */
  seasonReset: 'neonDodge.seasonReset',
  /** Plain number mirror of the best score (the same value lives inside the save). */
  best: 'neonDodge.best',
  /** Old individual keys: read once for migration, then removed. */
  bestLegacy: 'neondodge.best.v1',
  soundLegacy: 'neondodge.sound.v1',
  coinsLegacy: 'neonDodge.coins',
  skinsLegacy: 'neonDodge.skins',
  skinLegacy: 'neonDodge.skin',
  themeLegacy: 'neonDodge.theme',
  dailyLegacy: 'neonDodge.daily',
  /** True once the first-run drag hint has been shown. */
  hintShown: 'neonDodge.hintShown',
  /** Comma list of power-up kinds whose first-time hint was shown. */
  powerHints: 'neonDodge.powerHints',
  /** Leaderboard username (asked once, changeable on the leaderboard screen). */
  username: 'neonDodge.username',
  /** Local leaderboard fallback: top 50 rows as JSON. */
  leaderboard: 'neonDodge.leaderboard',
  /** Time (ms) of the last accepted leaderboard submit, for the 20 s rate limit. */
  lastSubmit: 'neonDodge.lastSubmit',
  /** Campaign progress: per-level cleared/stars/best, unlocked rewards, achievements, daily dates. */
  campaign: 'neonDodge.campaign',
  /** Last known-good copy of the campaign save. */
  campaignBackup: 'neonDodge.campaign.backup',
  /** Raw text of an unreadable campaign save. */
  campaignUnreadable: 'neonDodge.campaign.unreadable',
  /** Player language choice (outside the save shape). */
  lang: 'nd.lang',
  /** Level-select scroll place: saved offset plus current level id. */
  lvScroll: 'nd.lvScroll',
  /** Duel lobby first-visit note flag (the only new duel key). */
  duelIntro: 'nd.duelIntro',
  /** Pass E Daily Challenge Run: local day tries and best score today only. */
  dcDay: 'nd.dcday',
  dcBest: 'nd.dcbest',
  /** Pass F item 9: display text size ("s" | "m" | "l") and higher contrast ("true" | "false"). */
  textSize: 'nd.set.textSize',
  contrast: 'nd.set.contrast',
  /** PASS H item 9: playfield background selection only. */
  bgTheme: 'nd.set.bgTheme',
  /** PASS K item 6: low-end visual effects switch only. */
  lowFx: 'nd.set.lowFx',
  /** PASS K item 7: drag sensitivity scale (0.8 | 1 | 1.25). */
  dragScale: 'nd.set.dragScale',
  /** PASS H item 7: local error log (last 20 errors on this device only). */
  errorLog: 'nd.err.log',
  /** PASS I item 5: local last 20 finished runs, newest first. No write until first run. */
  runHistory: 'nd.st.history',
  /** PASS L item 6: local last finished practice run for the static review. */
  practiceReview: 'nd.st.pracLast',
} as const;
