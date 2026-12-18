/**
 * PASS K item 3: TODAY CARD (Home).
 *
 * Read-only view of today's real Daily Challenge and 7-Day Login state.
 * Reads only the six keys named by the brief. It never writes, claims,
 * spends, schedules a timer or changes Daily Challenge rules.
 */

import { DAILY_CHALLENGE_BEST_KEY, DAILY_CHALLENGE_DAY_KEY, isValidDateKey, localDateKey, parseDailyBest, parseDailyDay } from './dailyChallenge';
import { formatString, t, type Locale } from './strings';

/** The only storage keys the Today card may read. */
export const TODAY_CARD_READ_KEYS = Object.freeze({
  dailyDay: DAILY_CHALLENGE_DAY_KEY,
  dailyBest: DAILY_CHALLENGE_BEST_KEY,
  loginDay: 'nd.st.loginDay',
  loginLastClaim: 'nd.st.loginLastClaim',
  quietHub: 'nd.set.quietHub',
  tourDone: 'nd.tour.done',
});

export interface TodayCardStorage {
  getItem(key: string): string | null;
}

export type TodayDailyKind = 'not-played' | 'best' | 'default';
export type TodayLoginKind = 'day' | 'claimed' | 'default';

export interface TodayCardView {
  /** True only when both show rules pass: quietHub is off and the calm tour is done. */
  visible: boolean;
  quietHub: boolean;
  tourDone: boolean;
  daily: {
    kind: TodayDailyKind;
    /** Real best score for today, or null when not played / calm default. */
    best: number | null;
    triesUsed: number;
    done: boolean;
  };
  login: {
    kind: TodayLoginKind;
    /** Real stored login day (1..7), or null when missing or malformed. */
    day: number | null;
  };
}

export interface TodayCardCopy {
  title: string;
  daily: string;
  login: string;
  play: string;
  ariaLabel: string;
}

function defaultStorage(): TodayCardStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(storage: TodayCardStorage | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function isQuietHubOn(raw: string | null): boolean {
  if (raw === null) return false;
  const value = raw.trim().toLowerCase();
  return value === 'true' || value === '1' || value === 'on';
}

function isTourDone(raw: string | null): boolean {
  // Same exact saved marker as calmTour.isCalmTourDone.
  return raw === '1' || raw === 'true' || raw === 'yes';
}

function parseLoginDay(raw: string | null): number | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!/^\d+$/.test(value)) return null;
  const day = Number(value);
  if (!Number.isInteger(day) || day < 1 || day > 7) return null;
  return day;
}

function parseBestOrNull(raw: string | null): number | null {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) return null;
  return parseDailyBest(raw);
}

/**
 * Read the Today card view from storage. Missing or malformed values fall back
 * to the calm default copy. This function only calls getItem.
 */
export function readTodayCard(
  todayKey?: string,
  storage?: TodayCardStorage | null,
): TodayCardView {
  const today = todayKey && isValidDateKey(todayKey) ? todayKey : localDateKey();
  const store = storage === undefined ? defaultStorage() : storage;
  const quietHub = isQuietHubOn(readRaw(store, TODAY_CARD_READ_KEYS.quietHub));
  const tourDone = isTourDone(readRaw(store, TODAY_CARD_READ_KEYS.tourDone));
  const visible = tourDone && !quietHub;

  const rawDay = readRaw(store, TODAY_CARD_READ_KEYS.dailyDay);
  const rawBest = readRaw(store, TODAY_CARD_READ_KEYS.dailyBest);
  const parsedDay = parseDailyDay(rawDay);
  let daily: TodayCardView['daily'];
  if (!parsedDay) {
    daily = { kind: 'default', best: null, triesUsed: 0, done: false };
  } else if (parsedDay.dateKey !== today || parsedDay.triesUsed === 0) {
    daily = { kind: 'not-played', best: null, triesUsed: 0, done: false };
  } else {
    const best = parseBestOrNull(rawBest);
    daily =
      best === null
        ? { kind: 'default', best: null, triesUsed: parsedDay.triesUsed, done: parsedDay.triesUsed >= 3 }
        : { kind: 'best', best, triesUsed: parsedDay.triesUsed, done: parsedDay.triesUsed >= 3 };
  }

  const rawClaim = readRaw(store, TODAY_CARD_READ_KEYS.loginLastClaim);
  const claimedToday = typeof rawClaim === 'string' && rawClaim.trim() === today;
  const loginDay = parseLoginDay(readRaw(store, TODAY_CARD_READ_KEYS.loginDay));
  let login: TodayCardView['login'];
  if (claimedToday) {
    login = { kind: 'claimed', day: loginDay };
  } else if (loginDay !== null) {
    login = { kind: 'day', day: loginDay };
  } else {
    login = { kind: 'default', day: null };
  }

  return { visible, quietHub, tourDone, daily, login };
}

/** Exact EN / zh copy for the Today card. */
export function todayCardCopy(view: TodayCardView, locale: Locale = 'en'): TodayCardCopy {
  const daily =
    view.daily.kind === 'not-played'
      ? t('today.daily.notPlayed', locale)
      : view.daily.kind === 'best' && view.daily.best !== null
        ? formatString(t('today.daily.best', locale), { score: view.daily.best })
        : t('today.daily.calm', locale);
  const login =
    view.login.kind === 'claimed'
      ? t('today.login.claimed', locale)
      : view.login.kind === 'day' && view.login.day !== null
        ? formatString(t('today.login.day', locale), { n: view.login.day })
        : t('today.login.calm', locale);
  return {
    title: t('today.title', locale),
    daily,
    login,
    play: t('today.play', locale),
    ariaLabel: t('today.sr', locale),
  };
}
