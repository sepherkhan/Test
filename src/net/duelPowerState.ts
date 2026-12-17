/** JSON shapes for the server-authoritative duel power-up state. */

export type DuelPowerKindJson = 'shield' | 'blink' | 'slow' | 'surge';

export interface DuelPowerSlotJson {
  index: number;
  at: number;
  offsetMs: number;
  kind: DuelPowerKindJson;
  color: string;
  durationMs: number;
  cooldownMs: number;
  nameKey?: string;
  label?: string;
  timeLeftMs?: number;
  countdownSec?: number;
  started?: boolean;
}

export interface DuelPowerEffectJson {
  kind: DuelPowerKindJson;
  color: string;
  slotIndex: number;
  startsAt: number;
  endsAt: number;
  durationMs: number;
  remainingMs: number;
  fraction: number;
  hazardsSkipped: number;
  maxHazards: number;
  hazardSpeed: number;
  scoreFactor: number;
}

export interface DuelPowerStateJson {
  matchId: string;
  startAt: number | null;
  endsAt: number | null;
  serverNow: number;
  elapsedMs: number;
  side: 'a' | 'b';
  ownerSide: 'a';
  schedule: DuelPowerSlotJson[];
  currentSlot: DuelPowerSlotJson | null;
  nextSlot: DuelPowerSlotJson | null;
  currentIndex: number;
  nextIndex: number;
  nextCountdownSec: number;
  own: {
    side: 'a' | 'b';
    playerId: string;
    effect: DuelPowerEffectJson | null;
    cooldownMs: number;
    cooldownSec: number;
    cooldownFraction: number;
    canUse: boolean;
    usedThisSlot: boolean;
    status: 'pending' | 'ready' | 'active' | 'cooldown' | 'used' | 'waiting';
    slotTimeLeftMs: number;
    slotCountdownSec: number;
  };
  opponent: {
    name: string;
    bot: boolean;
    effect: DuelPowerEffectJson | null;
  };
}
