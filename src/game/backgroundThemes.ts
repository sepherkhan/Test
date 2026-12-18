/**
 * PASS H item 9: FREE BACKGROUND THEMES.
 *
 * Four flat playfield backgrounds. Selection lives in one plain key:
 *   nd.set.bgTheme  "default" | "first_light" | "aurora" | "echo_field"
 * Missing or unknown values read as "default" and are never rewritten on read.
 * Unlock state is derived from live save/campaign data only; no unlock flags
 * are stored. Themes cost no SPARKS and use at most 3 flat shapes per theme.
 */

import { STORAGE_KEYS } from './config';

export type BgThemeId = 'default' | 'first_light' | 'aurora' | 'echo_field';
export type BgUnlockRule = 'always' | 'season_badge' | 'badges_25' | 'level_60';

export const BG_THEME_KEY = STORAGE_KEYS.bgTheme;
export const BG_THEME_DEFAULT: BgThemeId = 'default';
export const BG_THEME_IDS: readonly BgThemeId[] = Object.freeze([
  'default',
  'first_light',
  'aurora',
  'echo_field',
]);

/** Hard limit for decorative playfield shapes per theme. */
export const BG_MAX_SHAPES = 3;
/** Hard limit for shape drift speed, in playfield pixels per second. */
export const BG_MAX_DRIFT_PX_S = 6;

export interface BgShapeDef {
  /** Flat fill colour. No gradients, patterns, shadows or images. */
  readonly color: string;
  /** Flat fill alpha (0..1). */
  readonly alpha: number;
  /** Centre as a fraction of playfield width/height. */
  readonly x: number;
  readonly y: number;
  /** Radius as a fraction of min(width, height). */
  readonly radius: number;
  /** Bounded sinusoidal drift; peak speed = hypot(ax * wx, ay * wy). */
  readonly ax: number;
  readonly ay: number;
  readonly wx: number;
  readonly wy: number;
  readonly phase: number;
}

export interface BgThemeDef {
  readonly id: BgThemeId;
  /** Flat base colour. */
  readonly base: string;
  readonly unlock: BgUnlockRule;
  readonly shapes: readonly BgShapeDef[];
}

function shape(
  color: string,
  alpha: number,
  x: number,
  y: number,
  radius: number,
  ax: number,
  ay: number,
  wx: number,
  wy: number,
  phase: number,
): BgShapeDef {
  return Object.freeze({ color, alpha, x, y, radius, ax, ay, wx, wy, phase });
}

export const BG_THEMES: readonly BgThemeDef[] = Object.freeze([
  Object.freeze({
    id: 'default',
    base: '#0B0A1F',
    unlock: 'always',
    shapes: Object.freeze([]),
  }),
  Object.freeze({
    id: 'first_light',
    base: '#1F1A42',
    unlock: 'season_badge',
    shapes: Object.freeze([
      shape('#35F2FF', 0.06, 0.22, 0.28, 0.52, 12, 8, 0.22, 0.16, 0.3),
      shape('#35F2FF', 0.06, 0.78, 0.74, 0.42, 10, 9, 0.24, 0.18, 2.1),
    ]),
  }),
  Object.freeze({
    id: 'aurora',
    base: '#14102E',
    unlock: 'badges_25',
    shapes: Object.freeze([
      shape('#38E07B', 0.05, 0.24, 0.3, 0.5, 11, 8, 0.23, 0.17, 0.9),
      shape('#8A5CFF', 0.05, 0.76, 0.7, 0.46, 10, 9, 0.21, 0.19, 2.7),
    ]),
  }),
  Object.freeze({
    id: 'echo_field',
    base: '#171233',
    unlock: 'level_60',
    shapes: Object.freeze([
      shape('#8A5CFF', 0.05, 0.2, 0.26, 0.44, 12, 8, 0.22, 0.16, 0.4),
      shape('#8A5CFF', 0.05, 0.5, 0.62, 0.52, 10, 7, 0.2, 0.2, 1.8),
      shape('#8A5CFF', 0.05, 0.82, 0.34, 0.38, 9, 9, 0.24, 0.18, 3.1),
    ]),
  }),
]);

const BG_THEME_MAP: Map<string, BgThemeDef> = new Map(BG_THEMES.map((theme) => [theme.id, theme]));

export function isBgThemeId(value: unknown): value is BgThemeId {
  return typeof value === 'string' && BG_THEME_MAP.has(value);
}

/** Missing or unknown values fall back to Deep Night, without writing storage. */
export function normalizeBgTheme(value: unknown): BgThemeId {
  return isBgThemeId(value) ? value : BG_THEME_DEFAULT;
}

export function getBgTheme(id: unknown): BgThemeDef {
  const theme = isBgThemeId(id) ? BG_THEME_MAP.get(id) : null;
  return theme ?? BG_THEMES[0];
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked (private mode). */
  }
  return null;
}

/** Read nd.set.bgTheme. Missing, blocked or unknown values read as "default". */
export function readBgTheme(storage: Storage | null = storageOrNull()): BgThemeId {
  if (!storage) return BG_THEME_DEFAULT;
  try {
    return normalizeBgTheme(storage.getItem(BG_THEME_KEY));
  } catch {
    return BG_THEME_DEFAULT;
  }
}

/** Write nd.set.bgTheme. Only valid theme ids are written; errors return false. */
export function writeBgTheme(id: unknown, storage: Storage | null = storageOrNull()): boolean {
  if (!isBgThemeId(id) || !storage) return false;
  try {
    storage.setItem(BG_THEME_KEY, id);
    return true;
  } catch {
    return false;
  }
}

export function bgThemeNameKey(id: unknown): string {
  return `bgTheme.${normalizeBgTheme(id)}`;
}

export function bgThemeHintKey(id: unknown): string {
  const theme = getBgTheme(id);
  if (theme.unlock === 'season_badge') return 'bgTheme.hint.first_light';
  if (theme.unlock === 'badges_25') return 'bgTheme.hint.aurora';
  if (theme.unlock === 'level_60') return 'bgTheme.hint.echo_field';
  return '';
}

export interface BgUnlockSaveLike {
  /** Earned badge archive: normally `{ id, at, date }` records; plain id strings also count. */
  readonly badges?: readonly unknown[] | null;
  readonly stats?: {
    readonly levelBestCleared?: unknown;
    readonly boss4Cleared?: unknown;
  } | null;
}

export interface BgUnlockCampaignLike {
  readonly levels?: Readonly<Record<string, { readonly cleared?: unknown } | boolean | undefined>> | null;
  readonly lateUnlocked?: unknown;
}

/** Badge ids that represent season play, season rewards or the season archive badge. */
export const SEASON_BADGE_IDS: readonly string[] = Object.freeze([
  'ach_season5',
  'w4_season_10',
  'w4_season_top',
  'w5_s1',
  'w5_s2',
  'w5_s6',
  'season2_deep_tide',
]);

function badgeIds(save: BgUnlockSaveLike | null | undefined): string[] {
  const list = save && Array.isArray(save.badges) ? save.badges : [];
  const ids: string[] = [];
  for (const record of list) {
    if (typeof record === 'string') {
      if (record) ids.push(record);
      continue;
    }
    const id =
      record && typeof record === 'object' && typeof (record as { id?: unknown }).id === 'string'
        ? ((record as { id: string }).id)
        : '';
    if (id) ids.push(id);
  }
  return ids;
}

/** True when the live earned-badge archive holds any season badge. */
export function seasonBadgeEarned(save: BgUnlockSaveLike | null | undefined): boolean {
  const season = new Set(SEASON_BADGE_IDS);
  return badgeIds(save).some((id) => season.has(id) || /season/i.test(id));
}

/** Number of unique live earned badges. */
export function earnedBadgeCount(save: BgUnlockSaveLike | null | undefined): number {
  return new Set(badgeIds(save)).size;
}

/** True when campaign level 60 is cleared in live data. */
export function level60Cleared(
  campaign: BgUnlockCampaignLike | null | undefined,
  save: BgUnlockSaveLike | null | undefined,
): boolean {
  const direct = campaign?.levels?.['60'];
  if (direct === true || (typeof direct === 'object' && direct !== null && direct.cleared === true)) return true;
  if (campaign?.lateUnlocked === true) return true;
  const stats = save?.stats;
  if (!stats) return false;
  const best = Number(stats.levelBestCleared);
  return (Number.isFinite(best) && best >= 60) || stats.boss4Cleared === true;
}

/** Lock state is always derived from live save/campaign data; nothing is persisted. */
export function bgThemeUnlocked(
  id: unknown,
  save: BgUnlockSaveLike | null | undefined,
  campaign: BgUnlockCampaignLike | null | undefined,
): boolean {
  const theme = getBgTheme(id);
  if (theme.unlock === 'always') return true;
  if (theme.unlock === 'season_badge') return seasonBadgeEarned(save);
  if (theme.unlock === 'badges_25') return earnedBadgeCount(save) >= 25;
  return level60Cleared(campaign, save);
}

export function unlockedBgThemes(
  save: BgUnlockSaveLike | null | undefined,
  campaign: BgUnlockCampaignLike | null | undefined,
): BgThemeId[] {
  return BG_THEME_IDS.filter((id) => bgThemeUnlocked(id, save, campaign));
}

/** Peak drift speed (px/s) of one shape; every theme shape stays at or below 6 px/s. */
export function bgShapeMaxSpeed(shapeDef: BgShapeDef): number {
  return Math.hypot(shapeDef.ax * shapeDef.wx, shapeDef.ay * shapeDef.wy);
}

/** Bounded flat-shape centre for a given elapsed time in seconds. */
export function bgShapePosition(
  shapeDef: BgShapeDef,
  time: number,
  width: number,
  height: number,
): { x: number; y: number; radius: number } {
  const t = Number.isFinite(time) ? time : 0;
  const w = Math.max(0, Number.isFinite(width) ? width : 0);
  const h = Math.max(0, Number.isFinite(height) ? height : 0);
  return {
    x: shapeDef.x * w + Math.sin(t * shapeDef.wx + shapeDef.phase) * shapeDef.ax,
    y: shapeDef.y * h + Math.cos(t * shapeDef.wy + shapeDef.phase * 0.7) * shapeDef.ay,
    radius: Math.min(w, h) * shapeDef.radius,
  };
}

/**
 * Draw one flat playfield background: base fill plus at most 3 flat circles.
 * No gradients, patterns, shadows, images or per-frame allocations. `staticMode`
 * freezes every shape at time 0 (Calm Play, Reduce Motion and hidden tabs).
 */
export function drawBgTheme(
  ctx: CanvasRenderingContext2D,
  id: unknown,
  elapsedSeconds: number,
  width: number,
  height: number,
  staticMode = false,
): void {
  const theme = getBgTheme(id);
  const w = Math.max(0, Number.isFinite(width) ? width : 0);
  const h = Math.max(0, Number.isFinite(height) ? height : 0);
  const canSave = typeof ctx.save === 'function';
  if (canSave) ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.base;
  ctx.fillRect(0, 0, w, h);
  const t = staticMode ? 0 : elapsedSeconds;
  for (const shapeDef of theme.shapes) {
    const pos = bgShapePosition(shapeDef, t, w, h);
    ctx.globalAlpha = shapeDef.alpha;
    ctx.fillStyle = shapeDef.color;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, pos.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  if (canSave && typeof ctx.restore === 'function') ctx.restore();
}
