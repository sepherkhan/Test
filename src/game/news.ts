/**
 * Pass D "What's new" card state.
 *
 * The card has one plain localStorage key outside the save shape: `nd.newsSeen`.
 * It is written only when the player dismisses the card. Showing the card must
 * never write it, so a reload before dismissal shows the card again.
 */

import { readString, writeString } from './storage';

export const NEWS_SEEN_KEY = 'nd.newsSeen';
export const NEWS_SEEN_VALUE = 'passD-1';

/** Raw stored value, or '' on a fresh save. */
export function readNewsSeen(): string {
  return readString(NEWS_SEEN_KEY, '');
}

/** True until the Pass D card has been dismissed once. */
export function shouldShowNews(seen: string = readNewsSeen()): boolean {
  return seen !== NEWS_SEEN_VALUE;
}

/** Write the single Pass D seen flag. Never called on show, only on dismiss. */
export function markNewsSeen(): void {
  writeString(NEWS_SEEN_KEY, NEWS_SEEN_VALUE);
}

export interface NewsGateState {
  /** Card flag already at the Pass D value. */
  seen: boolean;
  /** Game screen is Home (menu). Runs, boss levels, duels, crates and other screens do not qualify. */
  onHome: boolean;
  /** First-run guide / onboarding is open. */
  onboardingOpen: boolean;
  /** First-run tutorial is active in level 1. */
  onboardingActive: boolean;
  /** Duel boot link route; never stack the card over a challenge route. */
  duelRoute: boolean;
  /** Service worker update prompt is present; it must come before the card. */
  updatePrompt: boolean;
  /** Boot update-prompt check is still pending. */
  bootReady: boolean;
}

/**
 * Show order: first-run guide/onboarding, then update prompt, then this card.
 * If any earlier layer or modal is open, wait until it closes.
 */
export function canShowNews(state: NewsGateState): boolean {
  if (state.seen) return false;
  if (!state.bootReady) return false;
  if (!state.onHome) return false;
  if (state.onboardingOpen || state.onboardingActive) return false;
  if (state.duelRoute) return false;
  if (state.updatePrompt) return false;
  return true;
}

/** Fade duration in ms: 160 ms normal/Calm Play, 0 ms with Reduce Motion. */
export function newsFadeMs(reducedMotion: boolean): number {
  return reducedMotion ? 0 : 160;
}
