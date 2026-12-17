/**
 * Level select data and pure behavior helpers for the 70-level campaign.
 *
 * Chapters, pegs, boss marks, strings and scroll rules are derived from the
 * level table, so 60, 70, 80 or more levels work without hardcoded counts.
 */

import { STORAGE_KEYS } from './config';
import { isLevelOpen, LEVELS_TABLE, nextStarGap as nextStarGapFor, type LevelDef } from './levels';
import { readString, writeString } from './storage';
import { formatString, t, type Locale } from './strings';

export const LV_SCROLL_KEY = STORAGE_KEYS.lvScroll;
export const LV_GROUP_SIZE = 10;

export const LV_FLING = {
  phoneMax: 2400,
  tabletMax: 3000,
  decay: 0.94,
  frameMs: 16,
  stopSpeed: 40,
  snapDistance: 24,
  snapMs: 120,
  tapDistance: 8,
} as const;

export const LV_LAYOUT = {
  phone: {
    sidePad: 16,
    cols: 3,
    gap: 10,
    tileW: 97,
    tileH: 104,
    radius: 14,
    chapterGap: 20,
    numberTop: 10,
    numberSize: 20,
    nameTop: 36,
    nameSize: 11,
  },
  tablet: {
    sidePad: 24,
    cols: 5,
    gap: 12,
    tileW: 128,
    tileH: 104,
    radius: 16,
    chapterGap: 24,
    numberTop: 12,
    numberSize: 22,
    nameTop: 40,
    nameSize: 13,
  },
} as const;

export const LV_COLORS = {
  unlockedFill: '#1F1A42',
  clearedBorder: '#35F2FF',
  lockedFill: '#14102E',
  border: '#2B2456',
  number: '#F4F1FF',
  muted: '#A9A3C9',
  star: '#FFD36B',
  boss: '#FF3EA5',
} as const;

export interface LevelSelectDef {
  id: number;
  name: string;
  silver?: number;
  gold?: number;
  gauntlet?: { boss?: string } | null;
  bossSlot?: { ready?: boolean } | null;
  boss5?: boolean;
  boss4?: boolean;
}

export type LevelSelectDefFull = LevelDef;

export interface LevelChapter<T extends LevelSelectDef = LevelSelectDef> {
  index: number;
  start: number;
  end: number;
  levels: readonly T[];
}

export interface LevelSelectSaveState {
  levels: Readonly<Record<string, { cleared?: boolean; stars?: number; best?: number } | undefined>>;
  lateUnlocked?: boolean;
}

export interface LevelSelectProgress {
  cleared: ReadonlySet<number>;
  clearedIds: readonly number[];
  currentId: number | null;
  newestUnlockedId: number | null;
  highestClearedId: number | null;
  allClear: boolean;
  bossIds: ReadonlySet<number>;
  lateUnlocked: boolean;
  total: number;
}

export interface LevelTileModel {
  id: number;
  name: string;
  state: 'locked' | 'open' | 'current' | 'cleared';
  open: boolean;
  cleared: boolean;
  current: boolean;
  newestUnlocked: boolean;
  highestCleared: boolean;
  boss: boolean;
  stars: number;
  best: number;
  bestLabel: string | null;
  nextStarStars: 2 | 3 | null;
  nextStarGap: number | null;
  nextStarShown: number | null;
  nextStarLabel: string | null;
  ariaLabel: string;
}

export interface LevelScrollSave {
  offset: number;
  level: number;
}

function isLocaleValue(value: unknown): value is Locale {
  return value === 'en' || value === 'zh';
}

/** Language for the level-select copy: nd.lang, then ?lang=, else English. */
export function getLevelSelectLang(): Locale {
  const stored = readString('nd.lang', '');
  if (isLocaleValue(stored)) return stored;
  if (typeof window !== 'undefined') {
    try {
      const query = new URLSearchParams(window.location.search).get('lang');
      if (isLocaleValue(query)) return query;
    } catch {
      /* Ignore a malformed URL. */
    }
  }
  return 'en';
}

/** Localized string with optional {name} replacement. */
export function lvString(
  key: string,
  lang: Locale = getLevelSelectLang(),
  vars?: Readonly<Record<string, string | number>>,
): string {
  let out = t(key, lang);
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      out = out.split(`{${name}}`).join(String(value));
    }
  }
  return out;
}

export function formatLevelScore(value: number): string {
  const n = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return n.toLocaleString('en-US');
}

/** Fixed id order 1..N, then groups of 10. No hardcoded 60, 70 or 80. */
export function buildLevelChapters<T extends LevelSelectDef>(
  levels: readonly T[] = LEVELS_TABLE as unknown as readonly T[],
): LevelChapter<T>[] {
  const ordered = levels
    .filter((def) => Number.isFinite(def.id) && def.id >= 1)
    .slice()
    .sort((a, b) => a.id - b.id);
  const chapters: LevelChapter<T>[] = [];
  for (let i = 0; i < ordered.length; i += LV_GROUP_SIZE) {
    const chunk = ordered.slice(i, i + LV_GROUP_SIZE);
    if (chunk.length === 0) continue;
    chapters.push({
      index: chapters.length,
      start: chunk[0].id,
      end: chunk[chunk.length - 1].id,
      levels: chunk,
    });
  }
  return chapters;
}

export function chapterRangeLabel(start: number, end: number, lang: Locale = getLevelSelectLang()): string {
  return lvString('lv.group.range', lang, { a: start, b: end });
}

/** Pass D boss levels. L15/30/45 carry no boss flag in level data, so list them explicitly. */
export const PASS_D_BOSS_LEVEL_IDS: readonly number[] = Object.freeze([15, 30, 45, 60, 75]);
const PASS_D_BOSS_LEVEL_SET = new Set<number>(PASS_D_BOSS_LEVEL_IDS);

export function isBossLevelDef(def: LevelSelectDef): boolean {
  return (
    PASS_D_BOSS_LEVEL_SET.has(def.id) ||
    def.boss4 === true ||
    def.boss5 === true ||
    def.bossSlot?.ready === true ||
    Boolean(def.gauntlet && def.gauntlet.boss)
  );
}

/** Boss ids read from real level data, never from a hardcoded list. */
export function bossLevelIds(levels: readonly LevelSelectDef[] = LEVELS_TABLE): number[] {
  return levels
    .filter((def) => isBossLevelDef(def))
    .map((def) => def.id)
    .sort((a, b) => a - b);
}

/** Progress pegs and unlock state derived from the saved clears and level ids. */
export function levelSelectProgress(
  levels: readonly LevelSelectDef[] = LEVELS_TABLE,
  state: LevelSelectSaveState = { levels: {} },
): LevelSelectProgress {
  const ordered = levels
    .filter((def) => Number.isFinite(def.id) && def.id >= 1)
    .slice()
    .sort((a, b) => a.id - b.id);
  const cleared = new Set<number>();
  const clearedIds: number[] = [];
  for (const def of ordered) {
    if (state.levels[String(def.id)]?.cleared === true) {
      cleared.add(def.id);
      clearedIds.push(def.id);
    }
  }
  const lateUnlocked = state.lateUnlocked === true || clearedIds.some((id) => id > 60);
  const unlocked = ordered.filter((def) => cleared.has(def.id) || isLevelOpen(def.id, cleared, lateUnlocked));
  const current = ordered.find((def) => !cleared.has(def.id) && isLevelOpen(def.id, cleared, lateUnlocked));
  const allClear = ordered.length > 0 && printedAllCleared(ordered, cleared);
  return {
    cleared,
    clearedIds,
    currentId: current ? current.id : null,
    newestUnlockedId: unlocked.length > 0 ? unlocked[unlocked.length - 1].id : null,
    highestClearedId: clearedIds.length > 0 ? clearedIds[clearedIds.length - 1] : null,
    allClear,
    bossIds: new Set(bossLevelIds(ordered)),
    lateUnlocked,
    total: ordered.length,
  };
}

function printedAllCleared(levels: readonly LevelSelectDef[], cleared: ReadonlySet<number>): boolean {
  return levels.every((def) => cleared.has(def.id));
}

/** All display data for one tile. Locked tiles carry no score, stars, next-star or boss data. */
export function levelTileModel(
  def: LevelSelectDef,
  state: LevelSelectSaveState,
  progress: LevelSelectProgress = levelSelectProgress(LEVELS_TABLE, state),
  lang: Locale = getLevelSelectLang(),
): LevelTileModel {
  const cleared = progress.cleared.has(def.id);
  const open = cleared || isLevelOpen(def.id, progress.cleared, progress.lateUnlocked);
  const current = open && !cleared && progress.currentId === def.id;
  const newestUnlocked = open && progress.newestUnlockedId === def.id;
  const highestCleared = cleared && progress.highestClearedId === def.id;
  const boss = open && progress.bossIds.has(def.id);

  if (!open) {
    return {
      id: def.id,
      name: def.name,
      state: 'locked',
      open: false,
      cleared: false,
      current: false,
      newestUnlocked: false,
      highestCleared: false,
      boss: false,
      stars: 0,
      best: 0,
      bestLabel: null,
      nextStarStars: null,
      nextStarGap: null,
      nextStarShown: null,
      nextStarLabel: null,
      ariaLabel: `${def.id}, ${lvString('lv.locked', lang)}`,
    };
  }

  const prog = state.levels[String(def.id)];
  const stars = cleared ? Math.max(0, Math.min(3, Math.floor(Number(prog?.stars) || 0))) : 0;
  const best = Math.max(0, Math.floor(Number(prog?.best) || 0));
  const bestLabel = lvString('lv.best', lang, { n: formatLevelScore(best) });
  const nextStar = nextStarGapFor(def.id, best);
  const nextStarStars = nextStar ? nextStar.stars : null;
  const nextStarGap = nextStar ? nextStar.gap : null;
  const nextStarShown = nextStar ? nextStar.shown : null;
  const nextStarLabel = nextStar
    ? formatString(t('level.nextstar', lang), { n: nextStar.shown, s: nextStar.stars })
    : null;

  const parts = [`${def.id}`, def.name];
  if (cleared) {
    parts.push(`${stars} ★`, bestLabel);
  } else if (current) {
    parts.push(lvString('lv.current', lang));
  }
  if (boss) parts.push(lvString('lv.boss', lang));

  return {
    id: def.id,
    name: def.name,
    state: cleared ? 'cleared' : current ? 'current' : 'open',
    open: true,
    cleared,
    current,
    newestUnlocked,
    highestCleared,
    boss,
    stars,
    best,
    bestLabel,
    nextStarStars,
    nextStarGap,
    nextStarShown,
    nextStarLabel,
    ariaLabel: parts.join(', '),
  };
}

/** Tap = press and release within 8 px. */
export function isLevelSelectTap(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  maxDistance: number = LV_FLING.tapDistance,
): boolean {
  return Math.hypot(endX - startX, endY - startY) <= maxDistance;
}

/** Fling release speed limit: 2400 px/s on phone, 3000 px/s on iPad. */
export function maxFlingSpeed(tablet: boolean): number {
  return tablet ? LV_FLING.tabletMax : LV_FLING.phoneMax;
}

export function clampFlingSpeed(velocity: number, tablet: boolean): number {
  const max = maxFlingSpeed(tablet);
  return Math.max(-max, Math.min(max, velocity));
}

/** One 16 ms fling step: move by the current speed, then decay x0.94. */
export function stepFling(velocity: number): { velocity: number; delta: number } {
  return {
    velocity: velocity * LV_FLING.decay,
    delta: velocity * (LV_FLING.frameMs / 1000),
  };
}

export function flingIsActive(velocity: number): boolean {
  return Math.abs(velocity) >= LV_FLING.stopSpeed;
}

/**
 * On fling stop only, a chapter header within 24 px of the viewport top snaps
 * to the top. Returns the delta to add to scrollTop, or null when no snap.
 */
export function softSnapDelta(
  headerTops: readonly number[],
  distance: number = LV_FLING.snapDistance,
): number | null {
  let best: number | null = null;
  for (const top of headerTops) {
    if (!Number.isFinite(top)) continue;
    if (Math.abs(top) <= distance && (best === null || Math.abs(top) < Math.abs(best))) best = top;
  }
  return best;
}

export function serializeLevelScroll(offset: number, level: number): string {
  const safeOffset = Number.isFinite(offset) ? Math.max(0, Math.round(offset)) : 0;
  const safeLevel = Number.isFinite(level) ? Math.max(1, Math.round(level)) : 1;
  return JSON.stringify({ offset: safeOffset, level: safeLevel });
}

/** Read nd.lvScroll. Accepts the JSON written here and simple offset:level text. */
export function parseLevelScroll(raw: string | null): LevelScrollSave | null {
  if (raw === null || raw === '') return null;
  const clean = raw.trim();
  if (clean === '') return null;
  try {
    const parsed: unknown = JSON.parse(clean);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const r = parsed as Record<string, unknown>;
      const offset = Number(r.offset ?? r.scrollTop ?? r.top);
      const level = Number(r.level ?? r.levelId ?? r.id);
      if (Number.isFinite(offset) && Number.isFinite(level)) {
        return {
          offset: Math.max(0, Math.round(offset)),
          level: Math.max(1, Math.round(level)),
        };
      }
    }
  } catch {
    /* Fall through to the simple separator form. */
  }
  const match = /^(-?\d+(?:\.\d+)?)\s*[:,|]\s*(\d+(?:\.\d+)?)$/.exec(clean);
  if (!match) return null;
  const offset = Number(match[1]);
  const level = Number(match[2]);
  if (!Number.isFinite(offset) || !Number.isFinite(level)) return null;
  return {
    offset: Math.max(0, Math.round(offset)),
    level: Math.max(1, Math.round(level)),
  };
}

export function readLevelScroll(): LevelScrollSave | null {
  return parseLevelScroll(readString(STORAGE_KEYS.lvScroll, ''));
}

export function writeLevelScroll(offset: number, level: number): void {
  writeString(STORAGE_KEYS.lvScroll, serializeLevelScroll(offset, level));
}

/** Target scroll offset that places an element at one third of the viewport height. */
export function runReturnScrollTop(tileTop: number, viewportHeight: number): number {
  return tileTop - viewportHeight / 3;
}

export function clampScrollTop(value: number, contentHeight: number, viewportHeight: number): number {
  const max = Math.max(0, contentHeight - viewportHeight);
  return Math.max(0, Math.min(max, value));
}
