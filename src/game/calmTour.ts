/**
 * Pass F item 3: FIRST-RUN CALM TOUR state and copy.
 *
 * Four static cards are shown once, on the first play. Returning players
 * (any save data at launch) never see the tour. The only key written is
 * `nd.tour.done = 1`, set on Skip (card 1) or after the last card.
 */

import { t, type Locale } from './strings';

export const CALM_TOUR_KEY = 'nd.tour.done';

export const CALM_TOUR_KEYS = Object.freeze({
  done: CALM_TOUR_KEY,
});

export const CALM_TOUR_CARD_COUNT = 4;

export type CalmTourCardId = 'move' | 'dodge' | 'pause' | 'calm';

export interface CalmTourCard {
  id: CalmTourCardId;
  titleKey: string;
  bodyKey: string;
}

export const CALM_TOUR_CARDS: readonly CalmTourCard[] = Object.freeze([
  { id: 'move', titleKey: 'tour.move.title', bodyKey: 'tour.move.body' },
  { id: 'dodge', titleKey: 'tour.dodge.title', bodyKey: 'tour.dodge.body' },
  { id: 'pause', titleKey: 'tour.pause.title', bodyKey: 'tour.pause.body' },
  { id: 'calm', titleKey: 'tour.calm.title', bodyKey: 'tour.calm.body' },
]);

export const CALM_TOUR_NEXT_KEY = 'tour.next';
export const CALM_TOUR_SKIP_KEY = 'tour.skip';

export interface CalmTourCardCopy {
  id: CalmTourCardId;
  title: string;
  body: string;
}

export interface CalmTourButtonCopy {
  next: string;
  skip: string;
}

export interface CalmTourStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): CalmTourStorage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function clampCardIndex(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(CALM_TOUR_CARDS.length - 1, Math.trunc(index)));
}

export function calmTourCard(index: number): CalmTourCard {
  return CALM_TOUR_CARDS[clampCardIndex(index)];
}

export function calmTourCardCopy(index: number, locale: Locale = 'en'): CalmTourCardCopy {
  const card = calmTourCard(index);
  return {
    id: card.id,
    title: t(card.titleKey, locale),
    body: t(card.bodyKey, locale),
  };
}

export function calmTourButtonCopy(locale: Locale = 'en'): CalmTourButtonCopy {
  return {
    next: t(CALM_TOUR_NEXT_KEY, locale),
    skip: t(CALM_TOUR_SKIP_KEY, locale),
  };
}

/** True after Skip or after the last card. Only the exact saved marker counts. */
export function isCalmTourDone(storage: CalmTourStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(CALM_TOUR_KEY);
    return raw === '1' || raw === 'true' || raw === 'yes';
  } catch {
    return false;
  }
}

/** Write `nd.tour.done = 1`. Returns false only when storage throws. */
export function markCalmTourDone(storage: CalmTourStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CALM_TOUR_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/** Existing players with any save data skip the tour, even without the key. */
export function shouldShowCalmTour(
  hadSaveData: boolean,
  storage: CalmTourStorage | null = defaultStorage(),
): boolean {
  if (hadSaveData) return false;
  return !isCalmTourDone(storage);
}
