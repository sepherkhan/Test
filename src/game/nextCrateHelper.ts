/**
 * PASS K item 2 — next-crate helper for the Collection header.
 *
 * One calm, read-only line: shows which crate is next and how many SPARKS are
 * left for it. No timer, no countdown, no percentage, no progress bar, no
 * animation, no sound and no storage writes.
 *
 * Data source (checked in the repo):
 *   `neonDodge.save` is the one versioned save key. It already holds both
 *   values this helper needs:
 *     - `sparks` — the current SPARKS balance.
 *     - `stats.cratesOpened` — how many crates have been opened.
 *   There are no `nd.st.*` keys for these two values in this repo; the
 *   `nd.st.*` keys are separate counters (quest days, practice runs, season
 *   history and so on). This helper reads only the existing save key above and
 *   never adds a save key or writes anything.
 *
 * Totals come from the live crate data: 41 crates (`CRATES.length`) and
 * 50 SPARKS per crate (`LOOT_COST`).
 */

import { STORAGE_KEYS } from './config';
import { CRATES } from './crates';
import { LOOT_COST } from './loot';
import { formatString, t, type Locale } from './strings';

export const NEXT_CRATE_SAVE_KEY = STORAGE_KEYS.save;
export const NEXT_CRATE_TOTAL = CRATES.length;
export const NEXT_CRATE_COST = LOOT_COST;

export interface ReadOnlyStorage {
  getItem(key: string): string | null;
}

export interface NextCrateInput {
  sparks: unknown;
  cratesOpened: unknown;
}

export interface NextCrateLine {
  /** 1-based number of the next crate (opened + 1). */
  next: number;
  total: number;
  /** SPARKS still needed, clamped to 0..cost and never negative. */
  gap: number;
  ready: boolean;
  /** Main part of the line ("Next crate: 5 of 41"). */
  main: string;
  /** Status tail (" · Ready to open" or " · 13 SPARKS to go"). */
  tail: string;
  /** Full line text, exact match for the brief. */
  text: string;
  /** Screen reader label: "Open Collection" / "打开图鉴". */
  label: string;
}

function defaultStorage(): ReadOnlyStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Read `sparks` and `stats.cratesOpened` from the existing save key. Read-only. */
export function readNextCrateInputs(storage: ReadOnlyStorage | null = defaultStorage()): NextCrateInput {
  let raw: string | null = null;
  try {
    raw = storage?.getItem(NEXT_CRATE_SAVE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw === null || raw === '') return { sparks: undefined, cratesOpened: undefined };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { sparks: undefined, cratesOpened: undefined };
    }
    const save = parsed as Record<string, unknown>;
    const stats =
      save.stats && typeof save.stats === 'object' && !Array.isArray(save.stats)
        ? (save.stats as Record<string, unknown>)
        : null;
    return { sparks: save.sparks, cratesOpened: stats ? stats.cratesOpened : undefined };
  } catch {
    return { sparks: undefined, cratesOpened: undefined };
  }
}

/** Gap in SPARKS to the next crate, clamped to 0..50. Never negative. */
export function nextCrateGap(sparks: number): number {
  if (!Number.isFinite(sparks)) return NEXT_CRATE_COST;
  const safe = Math.max(0, Math.floor(sparks));
  return Math.max(0, Math.min(NEXT_CRATE_COST, NEXT_CRATE_COST - safe));
}

/**
 * Build the helper line from the real save inputs. Returns null when the line
 * must hide: opened missing, not a number, negative, not an integer, or at or
 * past the last crate (41); sparks missing or not a number.
 */
export function nextCrateLine(input: NextCrateInput, locale: Locale = 'en'): NextCrateLine | null {
  const opened = input.cratesOpened;
  if (typeof opened !== 'number' || !Number.isFinite(opened) || !Number.isInteger(opened)) return null;
  if (opened < 0 || opened >= NEXT_CRATE_TOTAL) return null;
  const sparksRaw = input.sparks;
  if (typeof sparksRaw !== 'number' || !Number.isFinite(sparksRaw)) return null;

  const next = opened + 1;
  const gap = nextCrateGap(sparksRaw);
  const ready = sparksRaw >= NEXT_CRATE_COST;
  const main = formatString(t('col.next.main', locale), { n: next, total: NEXT_CRATE_TOTAL });
  const tail = ready
    ? t('col.next.ready', locale)
    : formatString(t('col.next.gap', locale), { g: gap });
  return {
    next,
    total: NEXT_CRATE_TOTAL,
    gap,
    ready,
    main,
    tail,
    text: `${main}${tail}`,
    label: t('col.next.label', locale),
  };
}

/** Read the existing save key and build the line for the current locale. */
export function readNextCrateLine(
  locale: Locale = 'en',
  storage: ReadOnlyStorage | null = defaultStorage(),
): NextCrateLine | null {
  return nextCrateLine(readNextCrateInputs(storage), locale);
}
