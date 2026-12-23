/**
 * Typed facade for the shared duel power-up rules.
 * Worker and browser both use hosting/duel-powerups.js as the single source.
 */

import {
  DUEL_POWERUP_EARLY_MS,
  DUEL_POWERUP_FIRST_MS,
  DUEL_POWERUP_GAP_MS,
  DUEL_POWERUP_HUD_HEIGHT_PX,
  DUEL_POWERUP_MATCH_MS,
  DUEL_POWERUP_ORDER,
  DUEL_POWERUP_WAITING_MS,
  DUEL_POWERUPS,
  buildDuelPowerState,
  duelAcceptedScore,
  duelActiveEffect,
  duelBaseScoreForTime,
  duelBlinkEndsNow,
  duelCooldownRemainingMs,
  duelHudTiming,
  duelPowerEffectWindow,
  duelPowerForSlot,
  duelSeatPowerState,
  duelSlotAt,
  duelSlotCountdownSec,
  evaluateDuelPowerUse,
} from '../../hosting/duel-powerups.js';

export type DuelPowerKind = 'shield' | 'blink' | 'slow' | 'surge';

export interface DuelPowerDef {
  readonly kind: DuelPowerKind;
  readonly key: string;
  readonly color: string;
  readonly rgb: string;
  readonly durationMs: number;
  readonly cooldownMs: number;
  readonly maxHazards: number;
  readonly hazardSpeed: number;
  readonly scoreFactor: number;
  readonly startLagMs: number;
  readonly onePerSlot: boolean;
}

export const DUEL_POWER_KINDS: readonly DuelPowerKind[] = ['shield', 'blink', 'slow', 'surge'] as const;
export const DUEL_POWER_COLORS: Readonly<Record<DuelPowerKind, string>> = Object.freeze({
  shield: '#35F2FF',
  blink: '#FFD36B',
  slow: '#8A5CFF',
  surge: '#FF3EA5',
});
export const DUEL_POWER_TIMINGS = Object.freeze({
  shieldMs: 8_000,
  shieldCooldownMs: 15_000,
  blinkMs: 6_000,
  blinkMaxHazards: 2,
  blinkCooldownMs: 20_000,
  slowMs: 3_000,
  slowStartLagMs: 70,
  slowFactor: 0.75,
  surgeMs: 2_500,
  surgeFactor: 1.5,
  firstSlotMs: DUEL_POWERUP_FIRST_MS,
  slotGapMs: DUEL_POWERUP_GAP_MS,
  earlyMs: DUEL_POWERUP_EARLY_MS,
  waitingMs: DUEL_POWERUP_WAITING_MS,
  glowAlpha: 0.25,
  glowAlphaCalm: 0.12,
});

export {
  DUEL_POWERUP_EARLY_MS,
  DUEL_POWERUP_FIRST_MS,
  DUEL_POWERUP_GAP_MS,
  DUEL_POWERUP_HUD_HEIGHT_PX,
  DUEL_POWERUP_MATCH_MS,
  DUEL_POWERUP_ORDER,
  DUEL_POWERUP_WAITING_MS,
  DUEL_POWERUPS,
  buildDuelPowerState,
  duelAcceptedScore,
  duelActiveEffect,
  duelBaseScoreForTime,
  duelBlinkEndsNow,
  duelCooldownRemainingMs,
  duelHudTiming,
  duelPowerEffectWindow,
  duelPowerForSlot,
  duelSeatPowerState,
  duelSlotAt,
  duelSlotCountdownSec,
  evaluateDuelPowerUse,
};
