/**
 * Pass E DAILY CHALLENGE RUN: pure helpers only.
 *
 * One fixed run pattern per local calendar day. The seed is a local date key
 * (YYYY-MM-DD) hashed with 32-bit FNV-1a and expanded with mulberry32. No DOM,
 * no network, no device data and no save-store keys are touched here.
 */

import {
  INFINITE_PATTERNS,
  INFINITE_PATTERN_IDS,
  INFINITE_GAP_FLOOR,
  INFINITE_SPEED_CAP,
  INFINITE_SPEED_FLOOR,
  allowedPatternsAtMs,
  clampInfiniteGap,
  patternBaseGap,
  patternPartIntervalMs,
  pickAllowedPattern,
  stepFactorForTime,
  type InfinitePatternId,
} from './infinitePatterns';

/** Storage keys fixed by the brief. */
export const DAILY_CHALLENGE_DAY_KEY = 'nd.dcday';
export const DAILY_CHALLENGE_BEST_KEY = 'nd.dcbest';

export const DAILY_CHALLENGE_TRIES = 3;
export const DAILY_CHALLENGE_CAP_MS = 60_000;
export const DAILY_CHALLENGE_FIRST_SPAWN_MS = 1_000;
/** Quiet gap after a pattern tail before the next pattern (deterministic). */
export const DAILY_CHALLENGE_PATTERN_PAUSE_MS = 450;

/** Future weekly personal goal hook: one event per finished try (hit or cap). */
export const DAILY_CHALLENGE_WEEKLY_RUN_EVENT = 'neondodge:daily-challenge-weekly-run';

/** Finish reasons. Quit early consumes the try but never scores, so it does not credit the hook. */
export type DailyChallengeEnd = 'hit' | 'cap' | 'quit';

export interface DailyChallengeState {
  dateKey: string;
  triesUsed: number;
  best: number;
}

export interface DailyChallengeResolved extends DailyChallengeState {
  /** True when storage must be reset for the current local date. */
  reset: boolean;
  /** True when the clock moved back: keep the stored date, tries and best. */
  clockBack: boolean;
  /** True when the stored values should be written back in canonical form. */
  needsPersist: boolean;
}

export interface DailyChallengeCardView {
  dateKey: string;
  triesUsed: number;
  triesLeft: number;
  best: number;
  done: boolean;
}

export interface DailyChallengeResultView {
  dateKey: string;
  score: number;
  best: number;
  triesUsed: number;
  triesLeft: number;
  ended: DailyChallengeEnd;
  newBest: boolean;
}

export interface DailyPatternPlanEntry {
  atMs: number;
  patternId: InfinitePatternId;
  partIndex: number;
  gap: number;
  speed: number;
}

/** 32-bit FNV-1a over the UTF-8 bytes of a string. */
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  const bytes = new TextEncoder().encode(text);
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Standard mulberry32 PRNG, returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Local calendar date as YYYY-MM-DD (no UTC conversion). */
export function localDateKey(date: Date = new Date()): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** A real calendar date in YYYY-MM-DD form. */
export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(y, m - 1, d);
  return check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d;
}

/** Date key -> FNV-1a 32-bit seed. */
export function dailyChallengeSeed(dateKey: string): number {
  return fnv1a32(dateKey);
}

export function dailyChallengeRng(dateKey: string): () => number {
  return mulberry32(dailyChallengeSeed(dateKey));
}

/** No-modifier Infinite speed at a run time: base ramp x step factor x pattern mul. */
export function dailyChallengeSpeedFor(timeSeconds: number, patternSpeedMul = 1): number {
  const t = Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0;
  const energy = 6 + Math.floor(t / 30);
  const base = Math.min(INFINITE_SPEED_CAP, 600 + 14 * (energy - 1));
  const step = stepFactorForTime(t);
  const mul = Number.isFinite(patternSpeedMul) && patternSpeedMul > 0 ? patternSpeedMul : 1;
  return Math.max(INFINITE_SPEED_FLOOR, Math.min(INFINITE_SPEED_CAP, base * step * mul));
}

/** No-modifier gap for a PASS E pattern: base gap clamped to 128..260 px. */
export function dailyChallengeGapFor(id: InfinitePatternId): number {
  return clampInfiniteGap(patternBaseGap(id));
}

/**
 * Deterministic run plan for one date. By default it covers the 60 s run cap.
 * A longer horizon shows the full 30 s step-up pool with all five PASS E patterns.
 */
export function buildDailyPatternPlanFromSeed(
  seed: number,
  durationMs: number = DAILY_CHALLENGE_CAP_MS,
): DailyPatternPlanEntry[] {
  const rng = mulberry32(seed >>> 0);
  const cap = Number.isFinite(durationMs) ? Math.max(0, durationMs) : DAILY_CHALLENGE_CAP_MS;
  const out: DailyPatternPlanEntry[] = [];
  let atMs = DAILY_CHALLENGE_FIRST_SPAWN_MS;
  let guard = 0;
  while (atMs < cap - 1e-9 && guard < 10_000) {
    guard++;
    const id = pickAllowedPattern(atMs / 1000, rng());
    const def = INFINITE_PATTERNS[id] ?? INFINITE_PATTERNS.slowTide;
    const gap = dailyChallengeGapFor(def.id);
    for (let part = 0; part < def.walls; part++) {
      if (atMs >= cap - 1e-9) break;
      out.push({
        atMs,
        patternId: def.id,
        partIndex: part,
        gap,
        speed: dailyChallengeSpeedFor(atMs / 1000, def.speedMul),
      });
      if (part + 1 < def.walls) atMs += def.spacingMs;
      else atMs += patternPartIntervalMs(def.id, part) + DAILY_CHALLENGE_PATTERN_PAUSE_MS;
    }
  }
  return out;
}

export function buildDailyPatternPlan(
  dateKey: string,
  durationMs: number = DAILY_CHALLENGE_CAP_MS,
): DailyPatternPlanEntry[] {
  return buildDailyPatternPlanFromSeed(dailyChallengeSeed(dateKey), durationMs);
}

/** Parse "YYYY-MM-DD|triesUsed" (tries 0..3). Malformed data returns null. */
export function parseDailyDay(raw: string | null): { dateKey: string; triesUsed: number } | null {
  if (typeof raw !== 'string') return null;
  const sep = raw.indexOf('|');
  if (sep < 0) return null;
  const dateKey = raw.slice(0, sep);
  const triesRaw = raw.slice(sep + 1);
  if (!isValidDateKey(dateKey)) return null;
  if (!/^\d+$/.test(triesRaw)) return null;
  const triesUsed = Number(triesRaw);
  if (!Number.isInteger(triesUsed) || triesUsed < 0 || triesUsed > DAILY_CHALLENGE_TRIES) return null;
  return { dateKey, triesUsed };
}

/** Best score is a non-negative integer; missing or bad data means 0 (none). */
export function parseDailyBest(raw: string | null): number {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) return 0;
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

export function formatDailyDay(dateKey: string, triesUsed: number): string {
  const tries = Math.max(0, Math.min(DAILY_CHALLENGE_TRIES, Math.floor(triesUsed)));
  return `${dateKey}|${tries}`;
}

/**
 * Apply the local-date rule to raw storage values.
 * - Same day: keep tries and best.
 * - Forward jump / missing / bad data: reset tries and best for today.
 * - Clock back (today < stored date): keep stored date, tries and best; no reset.
 */
export function resolveDailyChallenge(
  rawDay: string | null,
  rawBest: string | null,
  todayKey: string,
): DailyChallengeResolved {
  const today = isValidDateKey(todayKey) ? todayKey : localDateKey();
  const parsedDay = parseDailyDay(rawDay);
  const storedBest = parseDailyBest(rawBest);
  if (parsedDay && today < parsedDay.dateKey) {
    return {
      dateKey: parsedDay.dateKey,
      triesUsed: parsedDay.triesUsed,
      best: storedBest,
      reset: false,
      clockBack: true,
      needsPersist: false,
    };
  }
  if (parsedDay && today === parsedDay.dateKey) {
    const canonicalDay = formatDailyDay(today, parsedDay.triesUsed);
    const canonicalBest = String(storedBest);
    return {
      dateKey: today,
      triesUsed: parsedDay.triesUsed,
      best: storedBest,
      reset: false,
      clockBack: false,
      needsPersist: rawDay !== canonicalDay || rawBest !== canonicalBest,
    };
  }
  return {
    dateKey: today,
    triesUsed: 0,
    best: 0,
    reset: true,
    clockBack: false,
    needsPersist: true,
  };
}

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(storage: Storage | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(storage: Storage | null, key: string, value: string): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    /* Storage blocked: keep the state in memory only. */
  }
}

export interface LoadedDailyChallenge extends DailyChallengeResolved {
  rawDay: string | null;
  rawBest: string | null;
}

export function loadDailyChallenge(
  todayKey: string,
  storage: Storage | null = defaultStorage(),
): LoadedDailyChallenge {
  const rawDay = readRaw(storage, DAILY_CHALLENGE_DAY_KEY);
  const rawBest = readRaw(storage, DAILY_CHALLENGE_BEST_KEY);
  const resolved = resolveDailyChallenge(rawDay, rawBest, todayKey);
  return { ...resolved, rawDay, rawBest };
}

/** Persist day and best together in canonical form. Never runs for clock-back. */
export function persistDailyChallenge(
  state: DailyChallengeState,
  storage: Storage | null = defaultStorage(),
): void {
  writeRaw(storage, DAILY_CHALLENGE_DAY_KEY, formatDailyDay(state.dateKey, state.triesUsed));
  writeRaw(storage, DAILY_CHALLENGE_BEST_KEY, String(Math.max(0, Math.floor(state.best))));
}

/**
 * Consume one try for the current local day. Returns ok=false when all 3 are used.
 * A reset (new day / forward jump) persists once before the try is counted.
 */
export function consumeDailyChallengeTry(
  todayKey: string,
  storage: Storage | null = defaultStorage(),
): { ok: boolean; state: DailyChallengeState; reset: boolean } {
  const loaded = loadDailyChallenge(todayKey, storage);
  const base: DailyChallengeState = {
    dateKey: loaded.dateKey,
    triesUsed: loaded.triesUsed,
    best: loaded.best,
  };
  if (loaded.triesUsed >= DAILY_CHALLENGE_TRIES) {
    if (loaded.needsPersist) persistDailyChallenge(base, storage);
    return { ok: false, state: base, reset: loaded.reset };
  }
  const next: DailyChallengeState = {
    dateKey: loaded.dateKey,
    triesUsed: loaded.triesUsed + 1,
    best: loaded.best,
  };
  persistDailyChallenge(next, storage);
  return { ok: true, state: next, reset: loaded.reset };
}

/** Highest score today only; a new local day resets it to the score of that day. */
export function recordDailyChallengeBest(
  runDateKey: string,
  inRunTriesUsed: number,
  score: number,
  storage: Storage | null = defaultStorage(),
): DailyChallengeState {
  const safeScore = Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
  const loaded = loadDailyChallenge(runDateKey, storage);
  if (loaded.dateKey !== runDateKey) {
    // The stored date moved on (clock forward): do not write an old-day score.
    return { dateKey: loaded.dateKey, triesUsed: loaded.triesUsed, best: loaded.best };
  }
  const triesUsed = Math.max(loaded.triesUsed, Math.max(0, Math.min(DAILY_CHALLENGE_TRIES, Math.floor(inRunTriesUsed))));
  const best = Math.max(loaded.best, safeScore);
  const next: DailyChallengeState = { dateKey: loaded.dateKey, triesUsed, best };
  if (loaded.needsPersist || best !== loaded.best || triesUsed !== loaded.triesUsed) {
    persistDailyChallenge(next, storage);
  }
  return next;
}

export function dailyChallengeCardView(state: DailyChallengeState): DailyChallengeCardView {
  const triesUsed = Math.max(0, Math.min(DAILY_CHALLENGE_TRIES, Math.floor(state.triesUsed)));
  return {
    dateKey: state.dateKey,
    triesUsed,
    triesLeft: DAILY_CHALLENGE_TRIES - triesUsed,
    best: Math.max(0, Math.floor(state.best)),
    done: triesUsed >= DAILY_CHALLENGE_TRIES,
  };
}

export function dailyChallengeResultView(
  state: DailyChallengeState,
  score: number,
  ended: DailyChallengeEnd,
  newBest: boolean,
): DailyChallengeResultView {
  const card = dailyChallengeCardView(state);
  const safeScore = ended === 'quit' ? 0 : Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
  return {
    dateKey: card.dateKey,
    score: safeScore,
    best: card.best,
    triesUsed: card.triesUsed,
    triesLeft: card.triesLeft,
    ended,
    newBest: ended !== 'quit' && newBest,
  };
}

/* --------------------------------------------------------------------------
   Weekly personal goal hook ("Play 3 runs")
   The weekly goal branch is not in this base yet. Keep the hook tiny: one
   in-memory counter plus one window event per finished try (hit or cap).
   No storage key, no SPARKS, no daily quest / badge / boss / season / board.
   -------------------------------------------------------------------------- */

let weeklyGoalRunCredits = 0;
export interface DailyChallengeWeeklyRunDetail {
  dateKey: string;
  score: number;
  timeMs: number;
  ended: DailyChallengeEnd;
}

export function getWeeklyGoalRunCredits(): number {
  return weeklyGoalRunCredits;
}

export function creditWeeklyGoalRun(detail: DailyChallengeWeeklyRunDetail): number {
  weeklyGoalRunCredits++;
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(DAILY_CHALLENGE_WEEKLY_RUN_EVENT, { detail: { ...detail } }));
    } catch {
      /* An event dispatch failure never blocks the finish. */
    }
  }
  return weeklyGoalRunCredits;
}

/** Tests only: reset the tiny in-memory hook counter. */
export function resetWeeklyGoalRunCreditsForTests(): void {
  weeklyGoalRunCredits = 0;
}

export const DAILY_CHALLENGE_PATTERN_IDS = INFINITE_PATTERN_IDS;
export const DAILY_CHALLENGE_GAP_FLOOR = INFINITE_GAP_FLOOR;
export { allowedPatternsAtMs };
