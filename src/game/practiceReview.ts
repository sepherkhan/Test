/**
 * PASS L item 6: Practice Replay Review.
 *
 * Local-only review of the last finished practice run (single boss practice or
 * Boss Chain Practice). Stored in `nd.st.pracLast` as one compact JSON object.
 * Practice only: no score submit, no leaderboard link, no reward, no network.
 *
 * Caps (exact):
 *   - 360 path points (2/s for 180 s), stored as compact [t, x, y] tuples.
 *   - 20 hit events, each stored as { t, x, y }.
 *   - 6 KB serialized cap. Over cap: downsample path to 1/s (180 points) and
 *     keep all hits; if still over, drop the path first and keep the hits.
 *   - Run over 180 s is cut at 180 s and flagged so the UI shows the cut note.
 *
 * Abort or quit mid-run discards the active recorder. Nothing is saved until a
 * run really finishes (single practice result or chain result except 'quit').
 * Hong Kong / zh copy is handled by callers through strings.ts.
 */

import { STORAGE_KEYS } from './config';
import { formatString, t, type Locale } from './strings';

export const PRACTICE_REVIEW_KEY = STORAGE_KEYS.practiceReview;
export const PRACTICE_REVIEW_MAX_PATH = 360;
export const PRACTICE_REVIEW_MAX_HITS = 20;
export const PRACTICE_REVIEW_MAX_MS = 180_000;
export const PRACTICE_REVIEW_MAX_BYTES = 6 * 1024;
export const PRACTICE_REVIEW_SAMPLE_MS = 500;
export const PRACTICE_REVIEW_DOWNSAMPLE_MS = 1_000;
const WORLD_MAX = 1_000;
const MAX_LEVEL = 100;
const MAX_SEGMENTS = 8;

/** One hit point. t is milliseconds from the start of the practice run. */
export interface PracticeReviewHit {
  t: number;
  x: number;
  y: number;
}

/** Compact path point: [tMs, x, y]. */
export type PracticeReviewPoint = [number, number, number];

/** [startMs, levelId] for each boss segment in the run. */
export type PracticeReviewSegment = [number, number];

export interface PracticeReviewRun {
  v: 1;
  /** Capped at 180,000 ms. */
  timeMs: number;
  /** True when the real run was longer than 180 s and the review is cut. */
  cut: boolean;
  /** Highest practice level id reached in this run. */
  bestReach: number;
  /** Absolute-time level segments, so each hit resolves to its level. */
  segments: PracticeReviewSegment[];
  path: PracticeReviewPoint[];
  hits: PracticeReviewHit[];
}

function finiteNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function clampMs(value: unknown): number {
  return Math.max(0, Math.min(PRACTICE_REVIEW_MAX_MS, Math.round(finiteNumber(value, 0))));
}

function clampCoord(value: unknown): number {
  return Math.max(0, Math.min(WORLD_MAX, Math.round(finiteNumber(value, 0))));
}

function clampLevel(value: unknown): number {
  return Math.max(1, Math.min(MAX_LEVEL, Math.round(finiteNumber(value, 1))));
}

function sanitizePath(raw: unknown): PracticeReviewPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: PracticeReviewPoint[] = [];
  for (const item of raw) {
    if (out.length >= PRACTICE_REVIEW_MAX_PATH) break;
    if (!Array.isArray(item) || item.length < 3) continue;
    const t = Math.max(0, Math.min(PRACTICE_REVIEW_MAX_MS, Math.round(finiteNumber(item[0], 0))));
    out.push([t, clampCoord(item[1]), clampCoord(item[2])]);
  }
  return out;
}

function sanitizeHits(raw: unknown): PracticeReviewHit[] {
  if (!Array.isArray(raw)) return [];
  const out: PracticeReviewHit[] = [];
  for (const item of raw) {
    if (out.length >= PRACTICE_REVIEW_MAX_HITS) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const t = Math.max(0, Math.min(PRACTICE_REVIEW_MAX_MS, Math.round(finiteNumber(r.t, 0))));
    out.push({ t, x: clampCoord(r.x), y: clampCoord(r.y) });
  }
  return out;
}

function sanitizeSegments(raw: unknown, fallbackLevel: number): PracticeReviewSegment[] {
  const out: PracticeReviewSegment[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (out.length >= MAX_SEGMENTS) break;
      if (!Array.isArray(item) || item.length < 2) continue;
      const t = Math.max(0, Math.min(PRACTICE_REVIEW_MAX_MS, Math.round(finiteNumber(item[0], 0))));
      const level = clampLevel(item[1]);
      const existing = out.findIndex((seg) => seg[0] === t);
      if (existing >= 0) out[existing] = [t, level];
      else out.push([t, level]);
    }
  }
  if (out.length === 0) out.push([0, clampLevel(fallbackLevel)]);
  out.sort((a, b) => a[0] - b[0]);
  return out;
}

/** Highest level reached among the run segments (or the supplied fallback). */
export function bestReachForSegments(
  segments: readonly PracticeReviewSegment[],
  fallback = 1,
): number {
  let best = clampLevel(fallback);
  for (const seg of segments) best = Math.max(best, clampLevel(seg[1]));
  return best;
}

/** Level active at time t (ms) from sorted segments. */
export function levelAtTime(
  segments: readonly PracticeReviewSegment[],
  t: number,
): number {
  let level = segments.length > 0 ? clampLevel(segments[0][1]) : 1;
  for (const seg of segments) {
    if (seg[0] <= t) level = clampLevel(seg[1]);
    else break;
  }
  return level;
}

/** Downsample a path to at most one point per 1 s bucket (<= 180 points). */
export function downsamplePathToOneSecond(
  path: readonly PracticeReviewPoint[],
): PracticeReviewPoint[] {
  const out: PracticeReviewPoint[] = [];
  let lastBucket = -1;
  for (const point of path) {
    const bucket = Math.floor(point[0] / PRACTICE_REVIEW_DOWNSAMPLE_MS);
    if (bucket === lastBucket) continue;
    out.push([point[0], point[1], point[2]]);
    lastBucket = bucket;
    if (out.length >= 180) break;
  }
  return out;
}

function jsonBytes(text: string): number {
  try {
    return new TextEncoder().encode(text).length;
  } catch {
    return text.length;
  }
}

function makeRun(raw: Partial<PracticeReviewRun> | null | undefined): PracticeReviewRun {
  const segments = sanitizeSegments(raw?.segments, raw?.bestReach ?? 1);
  const timeMs = clampMs(raw?.timeMs);
  return {
    v: 1,
    timeMs,
    cut: raw?.cut === true,
    bestReach: bestReachForSegments(segments, raw?.bestReach ?? 1),
    segments,
    path: sanitizePath(raw?.path),
    hits: sanitizeHits(raw?.hits),
  };
}

/**
 * Serialize one run under the byte cap. Tries the full path first; if over cap,
 * downsamples the path to 1/s and keeps all hits; if still over cap, drops the
 * path and keeps the hits. `maxBytes` is only overridden by tests.
 */
export function serializePracticeReview(
  run: PracticeReviewRun,
  maxBytes = PRACTICE_REVIEW_MAX_BYTES,
): string {
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.floor(maxBytes) : PRACTICE_REVIEW_MAX_BYTES;
  const base = makeRun(run);
  let text = JSON.stringify(base);
  if (jsonBytes(text) <= limit) return text;

  base.path = downsamplePathToOneSecond(base.path);
  text = JSON.stringify(base);
  if (jsonBytes(text) <= limit) return text;

  base.path = [];
  text = JSON.stringify(base);
  if (jsonBytes(text) <= limit) return text;

  // Defensive: even hits alone should be under 6 KB (20 tiny objects). If a
  // caller passes a tiny test cap, trim hits from the end only to stay valid.
  while (base.hits.length > 0 && jsonBytes(text) > limit) {
    base.hits.pop();
    text = JSON.stringify(base);
  }
  return text;
}

/** Parse and sanitize any stored value. Bad or empty data reads as null. */
export function sanitizePracticeReview(raw: unknown): PracticeReviewRun | null {
  if (raw === null || raw === undefined) return null;
  let value: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.trim() === '') return null;
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  if (!Array.isArray(obj.path) && !Array.isArray(obj.hits)) return null;
  return makeRun({
    v: 1,
    timeMs: finiteNumber(obj.timeMs, 0),
    cut: obj.cut === true,
    bestReach: finiteNumber(obj.bestReach, 1),
    segments: obj.segments as PracticeReviewSegment[] | undefined,
    path: obj.path as PracticeReviewPoint[] | undefined,
    hits: obj.hits as PracticeReviewHit[] | undefined,
  });
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Read the last practice review, or null when none exists / data is broken. */
export function readPracticeReview(storage: Storage | null = safeStorage()): PracticeReviewRun | null {
  if (!storage) return null;
  try {
    return sanitizePracticeReview(storage.getItem(PRACTICE_REVIEW_KEY));
  } catch {
    return null;
  }
}

/** True when a review can be opened. */
export function hasPracticeReview(storage: Storage | null = safeStorage()): boolean {
  return readPracticeReview(storage) !== null;
}

/** Save one finished practice run. Writes only nd.st.pracLast. */
export function savePracticeReview(
  run: PracticeReviewRun,
  storage: Storage | null = safeStorage(),
): string | null {
  if (!storage) return null;
  const text = serializePracticeReview(run);
  try {
    storage.setItem(PRACTICE_REVIEW_KEY, text);
    return text;
  } catch {
    return null;
  }
}

/** Clear the review. Removes only nd.st.pracLast and touches no other key. */
export function clearPracticeReview(storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(PRACTICE_REVIEW_KEY);
  } catch {
    /* Storage blocked: nothing to clear. */
  }
}

/** Visible clock as mm:ss, floored to the whole second (max 03:00). */
export function formatReviewClock(ms: number): string {
  const total = Math.max(0, Math.min(PRACTICE_REVIEW_MAX_MS, Math.floor(finiteNumber(ms, 0) / 1000)));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Spoken/static time copy: EN "1 minute 12 seconds", zh "1 分 12 秒". */
export function formatReviewSpokenTime(ms: number, locale: Locale): string {
  const total = Math.max(0, Math.min(PRACTICE_REVIEW_MAX_MS, Math.floor(finiteNumber(ms, 0) / 1000)));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (locale === 'zh') return `${m} 分 ${s} 秒`;
  return `${m} ${m === 1 ? 'minute' : 'minutes'} ${s} ${s === 1 ? 'second' : 'seconds'}`;
}

/** One static screen-reader text block for the review. The canvas is hidden from SR. */
export function buildPracticeReviewSr(run: PracticeReviewRun, locale: Locale): string {
  const pieces: string[] = [
    t('practice.review.srTitle', locale),
    formatString(t('practice.review.srTime', locale), { time: formatReviewSpokenTime(run.timeMs, locale) }),
    formatString(t('practice.review.srHits', locale), { n: String(run.hits.length) }),
  ];
  for (const hit of run.hits) {
    pieces.push(
      formatString(t('practice.review.srHit', locale), {
        time: formatReviewSpokenTime(hit.t, locale),
        level: String(levelAtTime(run.segments, hit.t)),
      }),
    );
  }
  if (run.cut) pieces.push(t('practice.review.srCut', locale));
  return locale === 'zh' ? pieces.join('') : pieces.join(' ');
}

/**
 * Active-run recorder. Kept in memory only; abort/quit simply drops it and
 * never calls savePracticeReview.
 */
export class PracticeReviewRecorder {
  private segments: PracticeReviewSegment[] = [];
  private path: PracticeReviewPoint[] = [];
  private hits: PracticeReviewHit[] = [];
  private nextSampleMs = 0;
  private lastPathT = -1;

  /** Add a new level segment at absolute run time startMs. */
  startSegment(startMs: number, level: number): void {
    const t = Math.max(0, Math.min(PRACTICE_REVIEW_MAX_MS, Math.round(finiteNumber(startMs, 0))));
    const lvl = clampLevel(level);
    const idx = this.segments.findIndex((seg) => seg[0] === t);
    if (idx >= 0) this.segments[idx] = [t, lvl];
    else this.segments.push([t, lvl]);
    this.segments.sort((a, b) => a[0] - b[0]);
  }

  /** Sample the orb position at run time tMs (2/s up to 180 s, max 360 points). */
  sample(tMs: number, x: number, y: number): void {
    const t = Math.round(finiteNumber(tMs, -1));
    if (t < 0 || t > PRACTICE_REVIEW_MAX_MS) return;
    if (this.path.length >= PRACTICE_REVIEW_MAX_PATH) return;
    if (t < this.nextSampleMs) return;
    if (this.lastPathT === t) return;
    this.path.push([t, clampCoord(x), clampCoord(y)]);
    this.lastPathT = t;
    // Keep the 2/s grid; a long frame skips forward without burst-filling.
    this.nextSampleMs = (Math.floor(t / PRACTICE_REVIEW_SAMPLE_MS) + 1) * PRACTICE_REVIEW_SAMPLE_MS;
  }

  /** Record a hit at run time tMs. Hits over 180 s and over 20 are not kept. */
  addHit(tMs: number, x: number, y: number): void {
    const t = Math.round(finiteNumber(tMs, -1));
    if (t < 0 || t > PRACTICE_REVIEW_MAX_MS) return;
    if (this.hits.length >= PRACTICE_REVIEW_MAX_HITS) return;
    this.hits.push({ t, x: clampCoord(x), y: clampCoord(y) });
  }

  /** Finish the run at total elapsed ms. Caps and flags the 180 s cut. */
  finish(totalMs: number): PracticeReviewRun {
    const raw = finiteNumber(totalMs, 0);
    const cut = raw > PRACTICE_REVIEW_MAX_MS;
    const timeMs = Math.max(0, Math.min(PRACTICE_REVIEW_MAX_MS, Math.round(raw)));
    return {
      v: 1,
      timeMs,
      cut,
      bestReach: bestReachForSegments(this.segments, 1),
      segments: sanitizeSegments(this.segments, 1),
      path: sanitizePath(this.path),
      hits: sanitizeHits(this.hits),
    };
  }
}
