/**
 * PASS J item 5: FIRST-RUN GUIDE REFRESH state and copy.
 *
 * One three-card static guide replaces the old calm tour and the old three-beat
 * tutorial entry. Only `nd.tour.done` is written, and only after the player acts
 * (Skip or Start First Run). Showing the guide and moving between cards write
 * nothing. Old saves never see the guide and keep their flag untouched.
 */

import { t, type Locale } from './strings';

export const CALM_TOUR_KEY = 'nd.tour.done';

export const CALM_TOUR_KEYS = Object.freeze({
  done: CALM_TOUR_KEY,
});

export const CALM_TOUR_CARD_COUNT = 3;

export type CalmTourCardId = 'move' | 'calm' | 'thumb';

export interface CalmTourCard {
  id: CalmTourCardId;
  titleKey: string;
  bodyKey: string;
}

export const CALM_TOUR_CARDS: readonly CalmTourCard[] = Object.freeze([
  { id: 'move', titleKey: 'tour.move.title', bodyKey: 'tour.move.body' },
  { id: 'calm', titleKey: 'tour.calm.title', bodyKey: 'tour.calm.body' },
  { id: 'thumb', titleKey: 'tour.thumb.title', bodyKey: 'tour.thumb.body' },
]);

export const CALM_TOUR_NEXT_KEY = 'tour.next';
export const CALM_TOUR_START_KEY = 'tour.start';
export const CALM_TOUR_SKIP_KEY = 'tour.skip';
export const CALM_TOUR_DRAG_KEY = 'tour.drag';

export interface CalmTourCardCopy {
  id: CalmTourCardId;
  title: string;
  body: string;
}

export interface CalmTourButtonCopy {
  next: string;
  start: string;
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
    start: t(CALM_TOUR_START_KEY, locale),
    skip: t(CALM_TOUR_SKIP_KEY, locale),
  };
}

export function calmTourVisualWord(locale: Locale = 'en'): string {
  return t(CALM_TOUR_DRAG_KEY, locale);
}

/** Plain progress text (not a live region). EN "1 of 3", zh "1/3". */
export function calmTourProgress(index: number, locale: Locale = 'en'): string {
  const step = clampCardIndex(index) + 1;
  return locale === 'zh' ? `${step}/${CALM_TOUR_CARDS.length}` : `${step} of ${CALM_TOUR_CARDS.length}`;
}

/** True after Skip or Start First Run. Only exact saved markers count. */
export function isCalmTourDone(storage: CalmTourStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(CALM_TOUR_KEY);
    return raw === 'true' || raw === '1' || raw === 'yes';
  } catch {
    return false;
  }
}

/** Write `nd.tour.done = true` once. Returns false only when storage throws. */
export function markCalmTourDone(storage: CalmTourStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    if (isCalmTourDone(storage)) return true;
    storage.setItem(CALM_TOUR_KEY, 'true');
    return true;
  } catch {
    return false;
  }
}

/**
 * Fresh save means the tutorial/guide flow has not been completed yet.
 * Old saves (tutorial done) and any save with a done flag never see the guide.
 */
export function shouldShowCalmTour(
  freshSave: boolean,
  storage: CalmTourStorage | null = defaultStorage(),
): boolean {
  if (!freshSave) return false;
  return !isCalmTourDone(storage);
}
