/**
 * PASS I item 5: MY LAST 20 RUNS.
 *
 * Local-only run history stored in `nd.st.history` as a JSON array, newest first.
 * The key is not written until the first finished run. Clear writes only this key.
 * No network, no save object changes, no UI side effects on write failure.
 */

import { STORAGE_KEYS } from './config';
import { formatString, t, type Locale } from './strings';

export const RUN_HISTORY_KEY = STORAGE_KEYS.runHistory;
export const RUN_HISTORY_LIMIT = 20;
const MAX_LEVEL = 100;
const MAX_SCORE = 999_999_999_999;

export type RunHistoryMode = 'campaign' | 'infinite' | 'practice' | 'daily';

export interface RunHistoryEntry {
  mode: RunHistoryMode;
  level: number;
  score: number;
  date: string;
}

export interface NewRunHistoryEntry {
  mode: RunHistoryMode;
  level?: number;
  score: number;
  /** Optional saved local date key; normally set at run end from the local clock. */
  date?: string;
}

export interface RunHistoryWriteResult {
  ok: boolean;
  entries: RunHistoryEntry[];
}

const MODES: readonly RunHistoryMode[] = ['campaign', 'infinite', 'practice', 'daily'];

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(): string | null {
  try {
    return safeStorage()?.getItem(RUN_HISTORY_KEY) ?? null;
  } catch {
    return null;
  }
}

function clampScore(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.max(0, Math.min(MAX_SCORE, n));
}

function clampLevel(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.max(0, Math.min(MAX_LEVEL, n));
}

function isRunMode(value: unknown): value is RunHistoryMode {
  return typeof value === 'string' && (MODES as readonly string[]).includes(value);
}

/** True for a real local calendar day in YYYY-MM-DD form. No timezone conversion. */
export function isValidRunDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(year, month - 1, day);
  return probe.getFullYear() === year && probe.getMonth() === month - 1 && probe.getDate() === day;
}

/** Local device date at run end, as YYYY-MM-DD. */
export function localRunDateKey(now: Date = new Date()): string {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Validate anything read from storage; bad entries are dropped and the list is capped at 20. */
export function sanitizeRunHistory(raw: unknown): RunHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: RunHistoryEntry[] = [];
  for (const item of raw) {
    if (out.length >= RUN_HISTORY_LIMIT) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    if (!isRunMode(r.mode)) continue;
    if (!isValidRunDate(r.date)) continue;
    const level = r.mode === 'infinite' || r.mode === 'daily' ? 0 : clampLevel(r.level);
    out.push({ mode: r.mode, level, score: clampScore(r.score), date: r.date });
  }
  return out;
}

/** Read `nd.st.history`, newest first. Missing or broken data reads as an empty list. */
export function readRunHistory(): RunHistoryEntry[] {
  const raw = readRaw();
  if (raw === null || raw === '') return [];
  try {
    return sanitizeRunHistory(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

/** Push one finished run to the front and drop the oldest entry after 20. */
export function appendRunHistory(
  input: NewRunHistoryEntry,
  now: Date = new Date(),
): RunHistoryWriteResult {
  const current = readRunHistory();
  const date = isValidRunDate(input.date) ? input.date : localRunDateKey(now);
  const entry: RunHistoryEntry = {
    mode: input.mode,
    level: input.mode === 'infinite' || input.mode === 'daily' ? 0 : clampLevel(input.level),
    score: clampScore(input.score),
    date,
  };
  const next = [entry, ...current].slice(0, RUN_HISTORY_LIMIT);
  const storage = safeStorage();
  if (!storage) return { ok: false, entries: current };
  try {
    storage.setItem(RUN_HISTORY_KEY, JSON.stringify(next));
    return { ok: true, entries: next };
  } catch {
    return { ok: false, entries: current };
  }
}

/** Clear only `nd.st.history` (write []). Returns false when storage refuses the write. */
export function clearRunHistory(): boolean {
  const storage = safeStorage();
  if (!storage) return false;
  try {
    storage.setItem(RUN_HISTORY_KEY, '[]');
    return true;
  } catch {
    return false;
  }
}

/** Plain number with commas, no unit word. */
export function formatRunScore(score: number): string {
  const n = clampScore(score);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** MM-DD in the current local year, full saved YYYY-MM-DD in another year. No Date shift. */
export function formatRunDate(date: string, now: Date = new Date()): string {
  if (!isValidRunDate(date)) return date;
  return date.startsWith(`${String(now.getFullYear()).padStart(4, '0')}-`) ? date.slice(5) : date;
}

/** Exact mode label in EN or zh. */
export function formatRunMode(entry: Pick<RunHistoryEntry, 'mode' | 'level'>, locale: Locale = 'en'): string {
  if (entry.mode === 'campaign') return formatString(t('stats.runLevel', locale), { n: entry.level });
  if (entry.mode === 'practice') return formatString(t('stats.runPractice', locale), { n: entry.level });
  if (entry.mode === 'daily') return t('stats.runDaily', locale);
  return t('stats.runInfinite', locale);
}

/** PASS I: in-memory recent run summaries for Stats. No storage key, no save shape change. */
export interface RecentRunSummary {
  level: number;
  score: number;
  best: number;
}

const MAX_RECENT_RUNS = 10;
const recent: RecentRunSummary[] = [];

export function recordRecentRun(entry: RecentRunSummary): void {
  recent.unshift({
    level: Math.max(1, Math.floor(Number.isFinite(entry.level) ? entry.level : 1)),
    score: Math.max(0, Math.floor(Number.isFinite(entry.score) ? entry.score : 0)),
    best: Math.max(0, Math.floor(Number.isFinite(entry.best) ? entry.best : 0)),
  });
  if (recent.length > MAX_RECENT_RUNS) recent.length = MAX_RECENT_RUNS;
}

export function getRecentRuns(): readonly RecentRunSummary[] {
  return recent;
}

export function clearRecentRuns(): void {
  recent.length = 0;
}
