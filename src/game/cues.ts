/**
 * Sound cue names, soft tone recipes, coalescing rules and the crate audio hook.
 *
 * The cue catalog is plain data so it can be tested without WebAudio. All tones
 * stay in the warm mid range (no piercing highs), fade in gently and sit below
 * the sound-effects master. Crate UI should call `playCrateCue` (or
 * `playCrateWheelBatch`) instead of reaching into AudioEngine internals.
 */

export type WheelTier = 'common' | 'rare' | 'epic' | 'legendary';

export const WHEEL_TIER_RANK: Readonly<Record<WheelTier, number>> = Object.freeze({
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
});

/** New polished cues. `levelup` already exists as a cue name. */
export const NEW_CUES = [
  'wheel-tick',
  'wheel-land-common',
  'wheel-land-rare',
  'wheel-land-epic',
  'wheel-land-legendary',
  'secret-swell',
  'secret_tell',
  'secret_hush',
  'secret_land',
  'secret_reveal',
  'secret_badge',
  'secret_idle_loop',
  'secret_close',
  'secret_skip',
  'secret_tile_sparkle',
  'ten-open-start',
  'ten-open-land',
  'equip',
  'owned-filter',
  'boss-warning',
  'revive-tick',
  'revive-success',
  'new-best',
  'spark-chime',
] as const;

export type NewCueName = (typeof NEW_CUES)[number];

export type SoundName =
  | 'click'
  | 'start'
  | 'tick'
  | 'go'
  | 'bonus'
  | 'shield'
  | 'shield-end'
  | 'smash'
  | 'levelup'
  | 'milestone'
  | 'fever'
  | 'power'
  | 'bomb'
  | 'death'
  | 'record'
  | 'win'
  | 'fail'
  | 'unlock'
  | 'gauntlet'
  | 'star'
  | 'near-miss'
  | 'shield-hit'
  | 'power-slow'
  | 'power-ghost'
  | 'power-magnet'
  | 'power-double'
  | 'power-aegis'
  | 'power-bomb'
  | 'clear'
  | 'clear3'
  | NewCueName;

/** Same shape as AudioEngine's tone options. */
export interface CueTone {
  f: number;
  f2?: number;
  type?: OscillatorType;
  d: number;
  v: number;
  delay?: number;
  attack?: number;
}

/** Soft two-note SPARKS chime: 523 Hz then 659 Hz, 180 ms each, 60 ms overlap, 40% of UI click gain. */
export const SPARK_CHIME = Object.freeze({
  hz: [523, 659] as const,
  durationMs: 180,
  overlapMs: 60,
  maxDurationMs: 420,
  clickGain: 0.1,
  peakGain: 0.04,
});

/** Safety limits for every new cue recipe. */
export const CUE_SAFETY = Object.freeze({
  minHz: 60,
  maxHz: 880,
  maxGain: 0.08,
  minAttackSeconds: 0.012,
});

/** Soft cue recipes (bass/pad/arp/bell music stays in music.ts). */
export const CUE_TONES: Readonly<Record<NewCueName, readonly CueTone[]>> = Object.freeze({
  'wheel-tick': [{ f: 440, type: 'triangle', d: 0.06, v: 0.036, attack: 0.014 }],
  'wheel-land-common': [
    { f: 440, type: 'triangle', d: 0.2, v: 0.055, attack: 0.025 },
    { f: 329.63, type: 'sine', d: 0.24, v: 0.04, attack: 0.03, delay: 0.015 },
  ],
  'wheel-land-rare': [
    { f: 440, type: 'triangle', d: 0.22, v: 0.05, attack: 0.025 },
    { f: 523.25, type: 'triangle', d: 0.26, v: 0.038, attack: 0.03, delay: 0.03 },
    { f: 659.25, type: 'sine', d: 0.3, v: 0.028, attack: 0.035, delay: 0.06 },
  ],
  'wheel-land-epic': [
    { f: 261.63, type: 'sine', d: 0.34, v: 0.038, attack: 0.03 },
    { f: 349.23, type: 'triangle', d: 0.36, v: 0.034, attack: 0.032, delay: 0.025 },
    { f: 440, type: 'triangle', d: 0.38, v: 0.03, attack: 0.034, delay: 0.05 },
    { f: 523.25, type: 'sine', d: 0.4, v: 0.024, attack: 0.04, delay: 0.075 },
  ],
  'wheel-land-legendary': [
    { f: 220, type: 'sine', d: 0.56, v: 0.028, attack: 0.04 },
    { f: 261.63, type: 'sine', d: 0.56, v: 0.026, attack: 0.04, delay: 0.03 },
    { f: 329.63, type: 'triangle', d: 0.56, v: 0.024, attack: 0.042, delay: 0.06 },
    { f: 440, type: 'triangle', d: 0.56, v: 0.022, attack: 0.042, delay: 0.09 },
    { f: 523.25, type: 'sine', d: 0.56, v: 0.018, attack: 0.045, delay: 0.12 },
    { f: 659.25, type: 'sine', d: 0.56, v: 0.016, attack: 0.045, delay: 0.15 },
  ],
  'secret-swell': [
    { f: 220, type: 'sine', d: 1.15, v: 0.026, attack: 0.2 },
    { f: 329.63, type: 'sine', d: 1.15, v: 0.026, attack: 0.22, delay: 0.05 },
    { f: 440, type: 'triangle', d: 1.15, v: 0.024, attack: 0.24, delay: 0.1 },
    { f: 523.25, type: 'sine', d: 1.05, v: 0.02, attack: 0.26, delay: 0.15 },
  ],
  secret_tell: [
    { f: 196, type: 'sine', d: 0.42, v: 0.022, attack: 0.09 },
    { f: 293.66, type: 'sine', d: 0.46, v: 0.018, attack: 0.1, delay: 0.08 },
  ],
  secret_hush: [
    { f: 164.81, type: 'sine', d: 0.36, v: 0.016, attack: 0.12 },
  ],
  secret_land: [
    { f: 220, type: 'sine', d: 0.5, v: 0.03, attack: 0.06 },
    { f: 329.63, type: 'triangle', d: 0.5, v: 0.024, attack: 0.07, delay: 0.05 },
    { f: 440, type: 'sine', d: 0.46, v: 0.02, attack: 0.08, delay: 0.1 },
  ],
  secret_reveal: [
    { f: 220, type: 'sine', d: 0.9, v: 0.028, attack: 0.16 },
    { f: 329.63, type: 'sine', d: 0.9, v: 0.026, attack: 0.16, delay: 0.06 },
    { f: 440, type: 'triangle', d: 0.86, v: 0.024, attack: 0.18, delay: 0.12 },
    { f: 523.25, type: 'sine', d: 0.8, v: 0.02, attack: 0.2, delay: 0.18 },
  ],
  secret_badge: [
    { f: 392, type: 'triangle', d: 0.32, v: 0.03, attack: 0.04 },
    { f: 523.25, type: 'sine', d: 0.34, v: 0.024, attack: 0.045, delay: 0.08 },
    { f: 659.25, type: 'sine', d: 0.32, v: 0.018, attack: 0.05, delay: 0.16 },
  ],
  secret_idle_loop: [
    { f: 261.63, type: 'sine', d: 0.6, v: 0.014, attack: 0.2 },
    { f: 392, type: 'sine', d: 0.6, v: 0.012, attack: 0.22, delay: 0.15 },
  ],
  secret_close: [
    { f: 293.66, type: 'sine', d: 0.24, v: 0.02, attack: 0.05 },
    { f: 220, type: 'sine', d: 0.28, v: 0.018, attack: 0.06, delay: 0.07 },
  ],
  secret_skip: [
    { f: 392, type: 'triangle', d: 0.1, v: 0.022, attack: 0.02 },
  ],
  secret_tile_sparkle: [
    { f: 659.25, type: 'sine', d: 0.16, v: 0.016, attack: 0.03 },
    { f: 783.99, type: 'sine', d: 0.18, v: 0.012, attack: 0.04, delay: 0.06 },
  ],
  'ten-open-start': [
    { f: 220, type: 'sine', d: 0.5, v: 0.032, attack: 0.045 },
    { f: 329.63, type: 'triangle', d: 0.5, v: 0.028, attack: 0.045, delay: 0.07 },
    { f: 440, type: 'triangle', d: 0.5, v: 0.024, attack: 0.05, delay: 0.14 },
    { f: 523.25, type: 'sine', d: 0.5, v: 0.02, attack: 0.055, delay: 0.21 },
  ],
  'ten-open-land': [
    { f: 220, type: 'sine', d: 0.62, v: 0.03, attack: 0.04 },
    { f: 261.63, type: 'sine', d: 0.62, v: 0.028, attack: 0.04, delay: 0.025 },
    { f: 329.63, type: 'triangle', d: 0.62, v: 0.025, attack: 0.042, delay: 0.05 },
    { f: 440, type: 'triangle', d: 0.62, v: 0.023, attack: 0.042, delay: 0.075 },
    { f: 523.25, type: 'sine', d: 0.58, v: 0.019, attack: 0.045, delay: 0.1 },
    { f: 659.25, type: 'sine', d: 0.54, v: 0.015, attack: 0.05, delay: 0.125 },
  ],
  equip: [
    { f: 329.63, type: 'triangle', d: 0.18, v: 0.05, attack: 0.02 },
    { f: 440, type: 'sine', d: 0.22, v: 0.045, attack: 0.025, delay: 0.06 },
  ],
  'owned-filter': [
    { f: 392, type: 'triangle', d: 0.08, v: 0.032, attack: 0.012 },
    { f: 293.66, type: 'sine', d: 0.1, v: 0.022, attack: 0.014, delay: 0.015 },
  ],
  'boss-warning': [
    { f: 164.81, type: 'triangle', d: 0.5, v: 0.07, attack: 0.06 },
    { f: 110, type: 'sine', d: 0.55, v: 0.05, attack: 0.07 },
    { f: 164.81, type: 'triangle', d: 0.45, v: 0.06, attack: 0.06, delay: 0.36 },
  ],
  'revive-tick': [{ f: 440, type: 'triangle', d: 0.06, v: 0.032, attack: 0.012 }],
  'revive-success': [
    { f: 220, type: 'sine', d: 0.5, v: 0.04, attack: 0.035 },
    { f: 329.63, type: 'triangle', d: 0.5, v: 0.034, attack: 0.035, delay: 0.07 },
    { f: 440, type: 'triangle', d: 0.5, v: 0.03, attack: 0.038, delay: 0.14 },
    { f: 523.25, type: 'sine', d: 0.46, v: 0.024, attack: 0.042, delay: 0.21 },
  ],
  'new-best': [
    { f: 220, type: 'sine', d: 0.5, v: 0.03, attack: 0.05 },
    { f: 440, type: 'triangle', d: 0.34, v: 0.055, attack: 0.03 },
    { f: 523.25, type: 'triangle', d: 0.34, v: 0.048, attack: 0.032, delay: 0.1 },
    { f: 659.25, type: 'sine', d: 0.36, v: 0.04, attack: 0.035, delay: 0.2 },
  ],
  'spark-chime': [
    { f: SPARK_CHIME.hz[0], type: 'sine', d: 0.18, v: SPARK_CHIME.peakGain, attack: 0.012 },
    { f: SPARK_CHIME.hz[1], type: 'sine', d: 0.18, v: SPARK_CHIME.peakGain, attack: 0.012, delay: 0.12 },
  ],
});


/** UI click recipe peak (v: 0.1). Calm sound forms stay at or below this level. */
export const UI_CLICK_PEAK = 0.1;

/** Calm Play sound spec: soft attack and capped peaks, no layered stab. */
export const CALM_SOUND_SPEC = Object.freeze({
  minAttackSeconds: 0.03,
  maxPeak: UI_CLICK_PEAK,
  secretRevealPeak: UI_CLICK_PEAK * 0.4,
  secretRevealMs: 240,
  hitPeak: UI_CLICK_PEAK * 0.4,
  hitMs: 120,
  nearMissPeak: UI_CLICK_PEAK * 0.25,
  nearMissMs: 20,
  wheelTickGapMs: 70,
});

/** Four loudest cues and their calm forms. */
export const CALM_CUE_TONES: Readonly<Record<string, readonly CueTone[]>> = Object.freeze({
  // One soft two-note chime, 240 ms total, peak 40% of UI click.
  secret_reveal: [
    { f: 440, type: 'sine', d: 0.12, v: CALM_SOUND_SPEC.secretRevealPeak, attack: 0.03 },
    { f: 659.25, type: 'sine', d: 0.12, v: CALM_SOUND_SPEC.secretRevealPeak, attack: 0.03, delay: 0.12 },
  ],
  // Hit / crash: soft low thud, 120 ms, peak 40% of UI click, no noise burst.
  smash: [{ f: 120, f2: 70, type: 'sine', d: 0.12, v: CALM_SOUND_SPEC.hitPeak, attack: CALM_SOUND_SPEC.minAttackSeconds }],
  death: [{ f: 120, f2: 64, type: 'sine', d: 0.12, v: CALM_SOUND_SPEC.hitPeak, attack: CALM_SOUND_SPEC.minAttackSeconds }],
  'shield-hit': [{ f: 120, f2: 74, type: 'sine', d: 0.12, v: CALM_SOUND_SPEC.hitPeak, attack: CALM_SOUND_SPEC.minAttackSeconds }],
  fail: [{ f: 120, f2: 68, type: 'sine', d: 0.12, v: CALM_SOUND_SPEC.hitPeak, attack: CALM_SOUND_SPEC.minAttackSeconds }],
  bomb: [{ f: 110, f2: 62, type: 'sine', d: 0.12, v: CALM_SOUND_SPEC.hitPeak, attack: CALM_SOUND_SPEC.minAttackSeconds }],
  // Near-miss whoosh: short soft click, 20 ms, peak 25% of UI click.
  'near-miss': [
    { f: 520, type: 'triangle', d: 0.02, v: CALM_SOUND_SPEC.nearMissPeak, attack: 0.03 },
  ],
  // Crate wheel ticks: all ticks off, one soft land click only.
  'wheel-land-common': [{ f: 330, type: 'sine', d: 0.08, v: 0.03, attack: 0.03 }],
  'wheel-land-rare': [{ f: 360, type: 'sine', d: 0.08, v: 0.03, attack: 0.03 }],
  'wheel-land-epic': [{ f: 392, type: 'sine', d: 0.09, v: 0.035, attack: 0.03 }],
  'wheel-land-legendary': [{ f: 440, type: 'sine', d: 0.1, v: 0.04, attack: 0.03 }],
  'ten-open-land': [{ f: 330, type: 'sine', d: 0.08, v: 0.03, attack: 0.03 }],
});

/** True when a calm cue recipe stays within the 30 ms attack and UI-click peak caps. */
export function isCalmCueTone(tone: CueTone): boolean {
  return (
    Number.isFinite(tone.f) &&
    tone.f >= CUE_SAFETY.minHz &&
    tone.f <= CUE_SAFETY.maxHz &&
    tone.v > 0 &&
    tone.v <= CALM_SOUND_SPEC.maxPeak &&
    (tone.attack ?? 0) >= CALM_SOUND_SPEC.minAttackSeconds
  );
}

/** True when a new-cue tone respects the gentle limits. */
export function isSoftCueTone(tone: CueTone): boolean {
  const f2 = tone.f2 ?? tone.f;
  return (
    Number.isFinite(tone.f) &&
    Number.isFinite(f2) &&
    tone.f >= CUE_SAFETY.minHz &&
    tone.f <= CUE_SAFETY.maxHz &&
    f2 >= CUE_SAFETY.minHz &&
    f2 <= CUE_SAFETY.maxHz &&
    Number.isFinite(tone.d) &&
    Number.isFinite(tone.v) &&
    tone.v > 0 &&
    tone.v <= CUE_SAFETY.maxGain &&
    (tone.attack ?? 0) >= CUE_SAFETY.minAttackSeconds &&
    (tone.delay ?? 0) >= 0 &&
    tone.d > (tone.attack ?? 0) + 0.02
  );
}

// ---------------------------------------------------------------------------
// Scheduling, coalescing and rate limits
// ---------------------------------------------------------------------------

/** Cue gate limits. Wheel ticks use a wider gap so rapid ticks never burst. */
export const CUE_GATE = Object.freeze({
  maxOneshotsPerSecond: 10,
  minRetriggerMs: 45,
  wheelTickMinGapMs: 70,
  wheelLandCoalesceMs: 60,
});

export type CueAdmitResult = 'ok' | 'retrigger' | 'rate' | 'coalesced';

/** Pure admission gate: global rate, same-cue retrigger, wheel tick/land coalescing. */
export class CueGate {
  private recent: { name: string; at: number }[] = [];

  admit(name: string, nowMs: number): CueAdmitResult {
    this.recent = this.recent.filter((r) => nowMs - r.at < 1000);
    if (name === 'wheel-tick') {
      const last = this.lastWhere((r) => r.name === 'wheel-tick');
      if (last && nowMs - last.at < CUE_GATE.wheelTickMinGapMs) return 'coalesced';
    }
    if (name.startsWith('wheel-land-')) {
      const last = this.lastWhere((r) => r.name.startsWith('wheel-land-'));
      if (last && nowMs - last.at < CUE_GATE.wheelLandCoalesceMs) return 'coalesced';
    }
    const same = this.lastWhere((r) => r.name === name);
    if (same && nowMs - same.at < CUE_GATE.minRetriggerMs) return 'retrigger';
    if (this.recent.length >= CUE_GATE.maxOneshotsPerSecond) return 'rate';
    this.recent.push({ name, at: nowMs });
    return 'ok';
  }

  recentNames(): string[] {
    return this.recent.map((r) => r.name);
  }

  reset(): void {
    this.recent = [];
  }

  private lastWhere(pred: (r: { name: string; at: number }) => boolean): { name: string; at: number } | undefined {
    for (let i = this.recent.length - 1; i >= 0; i--) {
      if (pred(this.recent[i])) return this.recent[i];
    }
    return undefined;
  }
}

/** Collapse tick times into one stream separated by at least `minGapMs`. */
export function coalesceTickTimes(times: readonly number[], minGapMs: number = CUE_GATE.wheelTickMinGapMs): number[] {
  const sorted = times.filter((t) => Number.isFinite(t)).sort((a, b) => a - b);
  const kept: number[] = [];
  for (const t of sorted) {
    if (kept.length === 0 || t - kept[kept.length - 1] >= minGapMs) kept.push(t);
  }
  return kept;
}

export interface WheelLanding {
  atMs: number;
  tier: WheelTier;
}

/**
 * Merge landings that land inside the same window; keep only the best tier
 * (legendary > epic > rare > common) and the earliest time in each group.
 */
export function coalesceWheelLandings(
  landings: readonly WheelLanding[],
  windowMs: number = CUE_GATE.wheelLandCoalesceMs,
): WheelLanding[] {
  const sorted = landings
    .filter((entry) => Number.isFinite(entry.atMs))
    .slice()
    .sort((a, b) => a.atMs - b.atMs);
  const out: WheelLanding[] = [];
  let groupStart = -Infinity;
  let bestAt = 0;
  let bestTier: WheelTier | null = null;
  const flush = (): void => {
    if (bestTier) out.push({ atMs: bestAt, tier: bestTier });
  };
  for (const entry of sorted) {
    if (bestTier && entry.atMs - groupStart <= windowMs) {
      if (WHEEL_TIER_RANK[entry.tier] > WHEEL_TIER_RANK[bestTier]) {
        bestTier = entry.tier;
      }
    } else {
      flush();
      bestTier = entry.tier;
      bestAt = entry.atMs;
      groupStart = entry.atMs;
    }
  }
  flush();
  return out;
}

/** Map any crate/box skin tier to the four wheel landing cue tiers. */
export function wheelTierFor(tier: string | null | undefined): WheelTier {
  switch (tier) {
    case 'rare':
      return 'rare';
    case 'epic':
      return 'epic';
    case 'red':
    case 'mythic':
    case 'legendary':
      return 'legendary';
    default:
      return 'common';
  }
}

export function wheelLandCue(tier: WheelTier): SoundName {
  return `wheel-land-${tier}` as SoundName;
}

export interface CueSink {
  play(name: SoundName): void;
}

export type CrateCue =
  | { type: 'wheel-tick' }
  | { type: 'wheel-land'; tier: WheelTier }
  | { type: 'secret-swell' }
  | { type: 'secret_tell' }
  | { type: 'secret_hush' }
  | { type: 'secret_land' }
  | { type: 'secret_reveal' }
  | { type: 'secret_badge' }
  | { type: 'secret_idle_loop' }
  | { type: 'secret_close' }
  | { type: 'secret_skip' }
  | { type: 'secret_tile_sparkle' }
  | { type: 'ten-open-start' }
  | { type: 'ten-open-land' }
  | { type: 'equip' }
  | { type: 'owned-filter' };

/**
 * Clean audio hook for crate UI. Pass the game AudioEngine (or any CueSink).
 * Coalescing, ducking, mute switches and safety limits are handled inside it.
 */
export function playCrateCue(sink: CueSink, cue: CrateCue): void {
  switch (cue.type) {
    case 'wheel-tick':
      sink.play('wheel-tick');
      break;
    case 'wheel-land':
      sink.play(wheelLandCue(cue.tier));
      break;
    case 'secret-swell':
      sink.play('secret-swell');
      break;
    case 'secret_tell':
      sink.play('secret_tell');
      break;
    case 'secret_hush':
      sink.play('secret_hush');
      break;
    case 'secret_land':
      sink.play('secret_land');
      break;
    case 'secret_reveal':
      sink.play('secret_reveal');
      break;
    case 'secret_badge':
      sink.play('secret_badge');
      break;
    case 'secret_idle_loop':
      sink.play('secret_idle_loop');
      break;
    case 'secret_close':
      sink.play('secret_close');
      break;
    case 'secret_skip':
      sink.play('secret_skip');
      break;
    case 'secret_tile_sparkle':
      sink.play('secret_tile_sparkle');
      break;
    case 'ten-open-start':
      sink.play('ten-open-start');
      break;
    case 'ten-open-land':
      sink.play('ten-open-land');
      break;
    case 'equip':
      sink.play('equip');
      break;
    case 'owned-filter':
      sink.play('owned-filter');
      break;
  }
}

/** One landing cue for a batch of wheels (e.g. 10 close landings); best tier wins. */
export function playCrateWheelBatch(sink: CueSink, tiers: readonly WheelTier[]): void {
  if (tiers.length === 0) return;
  let best = tiers[0];
  for (const tier of tiers) {
    if (WHEEL_TIER_RANK[tier] > WHEEL_TIER_RANK[best]) best = tier;
  }
  sink.play(wheelLandCue(best));
}
