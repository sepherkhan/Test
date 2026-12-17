/**
 * OSS Q1 juice pass helpers.
 *
 * Original implementation written for Neon Dodge; no third-party code or assets.
 * Timings are presentation-only and advance on the existing simulation frame dt.
 */

export type HitStopKind = 'death' | 'boss';
export type ConfettiKind = 'newBest' | 'clear' | 'achievement';

/** Existing cyan / pink / violet / amber palette as "r, g, b" triplets. */
export const JUICE_PALETTE = [
  '53,242,255',
  '255,62,165',
  '179,136,255',
  '255,211,77',
] as const;

export const CONFETTI_PALETTE = JUICE_PALETTE;
export const JUICE_CONFETTI_MAX = 60;

export const JUICE_PASS = {
  hitStop: {
    deathMs: 55,
    bossMs: 50,
    minMs: 45,
    maxMs: 70,
  },
  shake: {
    death: 4,
    deathMs: 140,
    boss: 2.6,
    bossMs: 110,
  },
  flash: {
    clear: 0.72,
    rgb: '255,211,77',
  },
  confetti: {
    max: JUICE_CONFETTI_MAX,
    maxLife: 0.95,
    counts: {
      clear: 48,
      newBest: 32,
      achievement: 24,
    },
    palette: JUICE_PALETTE,
  },
} as const;

/** Hit-stop duration clamped to the brief's 45-70 ms window. */
export function hitStopMs(kind: HitStopKind, requested?: number): number {
  const raw = requested ?? (kind === 'boss' ? JUICE_PASS.hitStop.bossMs : JUICE_PASS.hitStop.deathMs);
  if (!Number.isFinite(raw)) return kind === 'boss' ? JUICE_PASS.hitStop.bossMs : JUICE_PASS.hitStop.deathMs;
  return Math.max(JUICE_PASS.hitStop.minMs, Math.min(JUICE_PASS.hitStop.maxMs, Math.round(raw)));
}

export function confettiCount(kind: ConfettiKind): number {
  return Math.min(JUICE_CONFETTI_MAX, JUICE_PASS.confetti.counts[kind]);
}

/** True when an "r, g, b" colour sits in the red part of the hue wheel. */
export function isRedHue(rgb: string): boolean {
  const parts = rgb.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return false;
  const [r, g, b] = parts.map((n) => Math.max(0, Math.min(255, n)) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta <= 0.08) return false;
  let hue: number;
  if (max === r) hue = 60 * (((g - b) / delta) % 6);
  else if (max === g) hue = 60 * ((b - r) / delta + 2);
  else hue = 60 * ((r - g) / delta + 4);
  if (hue < 0) hue += 360;
  const sat = max === 0 ? 0 : delta / max;
  if (sat < 0.25) return false;
  return hue >= 344 || hue <= 20;
}
