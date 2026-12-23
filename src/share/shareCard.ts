/**
 * SHARE CARD V2 renderer: code-drawn static Canvas 2D cards.
 *
 * Formats: 1080 x 1080 (square) and 1080 x 1920 (story).
 * No image files, no shadow blur, no additive layers and no animation loops.
 * The glow is a normal source-over gradient at 12% alpha, inside both the
 * 25% pass D glow cap and the Reduce Motion 12% cap, so every mode draws the
 * same pixels. The skin badge uses the live character draw code at time 0 in
 * a frozen pose with additive compositing turned off.
 */

import { drawOrbArt, getSkin, isSkinId, STARTER_SKIN_ID, type SkinDef } from '../game/skins';
import { CRATE_TIER_COLORS } from '../game/crates';
import { MAX_LEVEL, nextStarRuleText } from '../game/levels';
import { modeName, normalizeGameMode, type GameMode } from '../game/modes';
import { STORAGE_KEYS } from '../game/config';
import { STRINGS } from '../game/strings';
import { safeDisplayName, stripBadChars } from '../../hosting/leaderboard-rules.js';
import { SHARE_SITE, SHARE_TITLE } from './shareConfig';
import {
  readShareFormat,
  readShareHideName,
  type ShareCardFormat,
} from './shareBits';
import { formatShareScore, resolveShareLocale, shareT, type ShareLocale } from './shareStrings';

export type { ShareCardFormat } from './shareBits';
export type ShareMode = GameMode;
export type ShareRank = 'ROOKIE' | 'RUNNER' | 'DODGER' | 'ACE' | 'LEGEND';

export interface ShareCardSize {
  readonly width: number;
  readonly height: number;
}

export const SHARE_SIZES: Readonly<Record<ShareCardFormat, ShareCardSize>> = Object.freeze({
  square: Object.freeze({ width: 1080, height: 1080 }),
  story: Object.freeze({ width: 1080, height: 1920 }),
});

export const SHARE_ACCENT = '#2EE6D6';
const SHARE_BADGE_BG = '#0B0F1A';
const SHARE_TEXT = '#eef4ff';
const SHARE_CHALLENGE_BG = '#14102E';
const SHARE_CHALLENGE_TEXT = '#35F2FF';
const SHARE_MUTED = '#93a3c8';
const SHARE_RANK_COLOR = '#a5f3fc';
const SHARE_FONT =
  '"Avenir Next", "Avenir", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
const TAU = Math.PI * 2;
const SCORE_MAX = 1_000_000_000;

export const SHARE_LAYOUT = Object.freeze({
  square: Object.freeze({
    badge: Object.freeze({ x: 872, y: 64, size: 144, radius: 16, border: 3 }),
    rowsY: 500,
    rowsStep: 60,
    rowFont: 56,
    minFont: 48,
    nextStarY: 740,
    nextStarFont: 48,
    nameY: 800,
    nameFont: 56,
    challenge: Object.freeze({ x: 72, y: 864, width: 936, height: 72, radius: 20, font: 52, minFont: 48, stroke: 2 }),
  }),
  story: Object.freeze({
    badge: Object.freeze({ x: 808, y: 260, size: 176, radius: 16, border: 3 }),
    rowsY: 920,
    rowsStep: 88,
    rowFont: 64,
    minFont: 56,
    nextStarY: 1196,
    nextStarFont: 56,
    nameY: 1320,
    nameFont: 64,
    challenge: Object.freeze({ x: 72, y: 1464, width: 936, height: 104, radius: 24, font: 60, minFont: 56, stroke: 3 }),
  }),
});

export const SHARE_RANKS: readonly ShareRank[] = Object.freeze(['ROOKIE', 'RUNNER', 'DODGER', 'ACE', 'LEGEND']);

/** Rank thresholds from the pass D rank rules. Uses the run score only. */
export const SHARE_RANK_MIN: Readonly<Record<ShareRank, number>> = Object.freeze({
  ROOKIE: 0,
  RUNNER: 1000,
  DODGER: 3000,
  ACE: 6000,
  LEGEND: 10000,
});

export function shareRankForScore(scoreRaw: number): ShareRank {
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.floor(scoreRaw)) : 0;
  if (score >= SHARE_RANK_MIN.LEGEND) return 'LEGEND';
  if (score >= SHARE_RANK_MIN.ACE) return 'ACE';
  if (score >= SHARE_RANK_MIN.DODGER) return 'DODGER';
  if (score >= SHARE_RANK_MIN.RUNNER) return 'RUNNER';
  return 'ROOKIE';
}

export interface ShareCardData {
  /** Equipped skin id. Validated against owned skins; locked or missing falls back to the starter. */
  skinId?: string | null;
  equippedSkinId?: string | null;
  /** Owned skin ids. When omitted, the live save is read (never written). */
  ownedSkinIds?: readonly string[] | null;
  owned?: readonly string[] | null;
  /** True only when the shared run is a cleared campaign level in normal play. */
  cleared?: boolean;
  /** Run score. Rank uses this score only. */
  score?: number;
  /** Best score for this mode/level. Zero or missing displays NO BEST YET. */
  best?: number;
  /** Best before this run, used to derive NEW BEST when newBest is omitted. */
  previousBest?: number;
  newBest?: boolean;
  mode?: ShareMode | string;
  level?: number | null;
  stars?: number;
  /** Live next-star rule text. Omit to resolve from the live level table; null/'' hides the line. */
  nextStarRule?: string | null;
  starRule?: string | null;
  liveStarRule?: string | null;
  username?: string | null;
  locale?: ShareLocale;
  /** Default true (HIDE NAME on). */
  hideName?: boolean;
  /** Accepted for calm/motion parity; the card is always static. */
  reducedMotion?: boolean;
  calmPlay?: boolean;
}

export interface ResolvedShareCardData {
  skin: SkinDef;
  skinId: string;
  rarityColor: string;
  score: number;
  best: number;
  bestText: string;
  hasBest: boolean;
  newBest: boolean;
  rank: ShareRank;
  rankLine: string;
  mode: ShareMode;
  modeName: string;
  level: number;
  showLevel: boolean;
  stars: number;
  showStars: boolean;
  cleared: boolean;
  showChallenge: boolean;
  challengeLine: string | null;
  nextStar: string | null;
  username: string;
  hideName: boolean;
  showName: boolean;
  locale: ShareLocale;
}

export interface ShareCardImage {
  canvas: HTMLCanvasElement;
  /** PNG data URL; usable as an <img> source for long-press saving. */
  dataUrl: string;
  width: number;
  height: number;
  format: ShareCardFormat;
  skinId: string;
  skinName: string;
  rarityColor: string;
  score: number;
  best: number;
  newBest: boolean;
  rank: ShareRank;
  mode: ShareMode;
  modeName: string;
  level: number;
  stars: number;
  nextStar: string | null;
  username: string;
  hideName: boolean;
}

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function cleanShareUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = stripBadChars(raw);
  if (!cleaned) return '';
  const clipped = Array.from(cleaned).slice(0, 12).join('').trim();
  if (!clipped) return '';
  return safeDisplayName(clipped);
}

interface StoredEquippedSkin {
  skin: string;
  owned: Set<string>;
  found: boolean;
}

/** Read the live equipped skin and owned list from the save key. Never writes. */
function readStoredEquippedSkin(): StoredEquippedSkin {
  const out: StoredEquippedSkin = { skin: '', owned: new Set<string>(), found: false };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return out;
    const raw = window.localStorage.getItem(STORAGE_KEYS.save);
    if (!raw) return out;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
    const r = parsed as Record<string, unknown>;
    out.found = true;
    if (Array.isArray(r.owned)) {
      for (const id of r.owned) if (typeof id === 'string' && isSkinId(id)) out.owned.add(id);
    }
    if (typeof r.skin === 'string' && isSkinId(r.skin)) out.skin = r.skin;
  } catch {
    /* Unreadable or blocked storage: fall back to the starter skin. */
  }
  return out;
}

function resolveSkin(input: ShareCardData, stored: StoredEquippedSkin): SkinDef {
  const explicitOwned = Array.isArray(input.ownedSkinIds)
    ? input.ownedSkinIds
    : Array.isArray(input.owned)
      ? input.owned
      : null;
  const owned = new Set<string>([STARTER_SKIN_ID]);
  if (explicitOwned) {
    for (const id of explicitOwned) if (typeof id === 'string' && isSkinId(id)) owned.add(id);
  } else if (stored.found) {
    for (const id of stored.owned) owned.add(id);
  }
  const rawId =
    typeof input.skinId === 'string' && input.skinId.trim()
      ? input.skinId.trim()
      : typeof input.equippedSkinId === 'string' && input.equippedSkinId.trim()
        ? input.equippedSkinId.trim()
        : stored.skin;
  if (rawId && isSkinId(rawId) && owned.has(rawId)) return getSkin(rawId);
  return getSkin(STARTER_SKIN_ID);
}

/** Normalize arbitrary data and resolve the safe, owned skin badge and card fields. */
export function resolveShareCard(data: ShareCardData | null | undefined): ResolvedShareCardData {
  const input = data ?? {};
  const stored = readStoredEquippedSkin();
  const skin = resolveSkin(input, stored);
  const mode = normalizeGameMode(input.mode);
  const locale: ShareLocale = input.locale === 'zh' ? 'zh' : input.locale === 'en' ? 'en' : resolveShareLocale();
  const score = clampInt(input.score, 0, SCORE_MAX, 0);
  const level = clampInt(input.level, 1, MAX_LEVEL, 1);
  const isCampaign = mode === 'campaign';
  const hasValidLevel =
    typeof input.level === 'number' &&
    Number.isFinite(input.level) &&
    Number.isInteger(input.level) &&
    input.level >= 1 &&
    input.level <= MAX_LEVEL;
  const cleared = input.cleared === true;
  const showChallenge = isCampaign && cleared && hasValidLevel;
  const stars = isCampaign ? clampInt(input.stars, 0, 3, 0) : 0;

  const hasPrevious = input.previousBest !== undefined && input.previousBest !== null && Number.isFinite(Number(input.previousBest));
  const previousBest = hasPrevious ? clampInt(input.previousBest, 0, SCORE_MAX, 0) : null;
  const hasBest = input.best !== undefined && input.best !== null && Number.isFinite(Number(input.best));
  let best = hasBest ? clampInt(input.best, 0, SCORE_MAX, 0) : hasPrevious ? Math.max(score, previousBest as number) : score;
  const newBest =
    typeof input.newBest === 'boolean'
      ? input.newBest && score > 0
      : hasPrevious
        ? score > (previousBest as number) && score > 0
        : false;
  if (newBest && best < score) best = score;

  const rank = shareRankForScore(score);
  const rankLine = shareT('share.rankLine', locale, { rank });

  let liveRule: string | null = null;
  if (isCampaign && stars < 3) {
    if (hasOwn(input, 'nextStarRule') || hasOwn(input, 'starRule') || hasOwn(input, 'liveStarRule')) {
      const raw = hasOwn(input, 'nextStarRule')
        ? input.nextStarRule
        : hasOwn(input, 'starRule')
          ? input.starRule
          : input.liveStarRule;
      if (typeof raw === 'string' && raw.trim()) liveRule = raw.trim();
    } else {
      const derived = nextStarRuleText(level, stars, locale);
      if (derived && derived.trim()) liveRule = derived.trim();
    }
  }
  const nextStar = liveRule ? shareT('share.nextStar', locale, { rule: liveRule }) : null;
  // The campaign card already draws the level row, so a cleared run strip is hook-only.
  const challengeLine = showChallenge ? shareChallengeText(level, locale, !isCampaign) : null;

  const hideName = typeof input.hideName === 'boolean' ? input.hideName : readShareHideName();
  const cleanedName = cleanShareUsername(input.username);
  const placeholder = locale === 'zh' ? '玩家' : 'Player';
  const showName = !hideName;
  const username = showName ? cleanedName || placeholder : '';

  const tier = skin.collectionTier ?? skin.character?.tier ?? 'common';
  const rarityColor = CRATE_TIER_COLORS[tier] ?? CRATE_TIER_COLORS.common;
  const bestText = best > 0 ? formatShareScore(best) : shareT('share.noBest', locale);

  return {
    skin,
    skinId: skin.id,
    rarityColor,
    score,
    best,
    bestText,
    hasBest: best > 0,
    newBest,
    rank,
    rankLine,
    mode,
    modeName: modeName(mode, locale),
    level,
    showLevel: isCampaign,
    stars,
    showStars: isCampaign && stars > 0,
    cleared,
    showChallenge,
    challengeLine,
    nextStar,
    username,
    hideName,
    showName,
    locale,
  };
}

/**
 * Challenge strip line. The main campaign card already shows the level number,
 * so the strip uses only the hook. `includeLevel` adds the level label for a
 * card that does not show it (joined with the same middle dot as card copy).
 */
export function shareChallengeText(level: number, locale: ShareLocale = 'en', includeLevel = false): string {
  const cta = shareT('share.challenge.cta', locale);
  if (!includeLevel) return cta;
  const safe = Number.isFinite(level) ? Math.max(1, Math.trunc(level)) : 1;
  const levelText = shareT('share.challenge.level', locale, { level: safe });
  return `${cta} · ${levelText}`;
}

interface ShareRow {
  key: 'best' | 'mode' | 'level' | 'stars';
  label: string;
  value: string;
}

/** Visible rows in order. Hidden rows are simply absent so the gap closes. */
export function shareRowsFor(data: ResolvedShareCardData): ShareRow[] {
  const rows: ShareRow[] = [
    { key: 'best', label: shareT('share.best', data.locale), value: data.bestText },
    { key: 'mode', label: shareT('share.mode', data.locale), value: data.modeName },
  ];
  if (data.showLevel) {
    rows.push({ key: 'level', label: shareT('share.level', data.locale), value: String(data.level) });
  }
  if (data.showStars) {
    rows.push({ key: 'stars', label: shareT('share.stars', data.locale), value: `${data.stars}/3` });
  }
  return rows;
}

/* -------------------------------------------------------------------------- */
/* Canvas helpers                                                             */
/* -------------------------------------------------------------------------- */

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number): void {
  ctx.font = `${weight} ${Math.max(8, Math.round(size))}px ${SHARE_FONT}`;
}

/** Fit text inside maxWidth without ever going below the format text floor. */
function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  preferred: number,
  floor: number,
): number {
  let size = Math.max(floor, preferred);
  for (let i = 0; i < 80; i++) {
    setFont(ctx, weight, size);
    const width = ctx.measureText(text).width;
    if (!Number.isFinite(width) || width <= maxWidth || size <= floor) break;
    size = Math.max(floor, size - Math.max(1, Math.round(size * 0.05)));
  }
  return size;
}

interface DrawTextOptions {
  align?: CanvasTextAlign;
  maxWidth: number;
  weight: number;
  size: number;
  floor: number;
  color: string | CanvasGradient;
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: DrawTextOptions,
): void {
  if (!text) return;
  const size = fitFontSize(ctx, text, options.maxWidth, options.weight, options.size, options.floor);
  ctx.save();
  ctx.textAlign = options.align ?? 'center';
  ctx.textBaseline = 'middle';
  setFont(ctx, options.weight, size);
  ctx.fillStyle = options.color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  skin: SkinDef,
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#050818');
  bg.addColorStop(0.48, '#0a1338');
  bg.addColorStop(1, '#02040d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Static glow, normal compositing, alpha at or below 12%.
  const glowX = width * 0.2;
  const glowY = height * 0.16;
  const radius = Math.max(width, height) * 0.62;
  const glow = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, radius);
  glow.addColorStop(0, `rgba(${skin.glow}, 0.12)`);
  glow.addColorStop(0.45, `rgba(${skin.glow}, 0.05)`);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Low-contrast static grid.
  const step = 90;
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 165, 255, 0.07)';
  ctx.lineWidth = 1;
  for (let x = step; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = step; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  // Deterministic static stars.
  ctx.save();
  for (let i = 0; i < 32; i++) {
    const sx = (((i * 197 + 53) % 997) / 997) * width;
    const sy = (((i * 331 + 97) % 991) / 991) * height;
    const sr = i % 6 === 0 ? 3 : 1.6;
    ctx.globalAlpha = i % 4 === 0 ? 0.12 : 0.08;
    ctx.fillStyle = i % 3 === 0 ? '#a5f3fc' : '#c4b5fd';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Thin rounded frame.
  ctx.save();
  roundedRectPath(ctx, 30, 30, width - 60, height - 60, 42);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.12)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw live character art with additive compositing forced off.
 * The proxy still forwards every drawing call and colour to the live code.
 */
function flatContext(ctx: CanvasRenderingContext2D): CanvasRenderingContext2D {
  return new Proxy(ctx, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value === 'function') return value.bind(target);
      return value;
    },
    set(target, prop, value) {
      if (prop === 'globalCompositeOperation') {
        (target as unknown as Record<string, unknown>)[prop as string] = 'source-over';
        return true;
      }
      (target as unknown as Record<string, unknown>)[prop as string] = value;
      return true;
    },
  });
}

function drawSkinBadge(
  ctx: CanvasRenderingContext2D,
  data: ResolvedShareCardData,
  format: ShareCardFormat,
): void {
  const box = SHARE_LAYOUT[format].badge;
  const { x, y, size, radius, border } = box;
  const cx = x + size / 2;
  const cy = y + size / 2;
  const bodyRadius = format === 'story' ? 52 : 43;

  ctx.save();
  roundedRectPath(ctx, x, y, size, size, radius);
  ctx.fillStyle = SHARE_BADGE_BG;
  ctx.fill();

  ctx.save();
  roundedRectPath(ctx, x, y, size, size, radius);
  ctx.clip();
  ctx.translate(cx, cy);
  // Frame 0, static pose, live skin draw code with additive layers turned off.
  drawOrbArt(flatContext(ctx), data.skin, 0, bodyRadius, 0, 0, { reducedMotion: true });
  ctx.restore();

  roundedRectPath(ctx, x, y, size, size, radius);
  ctx.strokeStyle = data.rarityColor;
  ctx.lineWidth = border;
  ctx.stroke();
  ctx.restore();
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  data: ResolvedShareCardData,
  format: ShareCardFormat,
): void {
  const geom = SHARE_LAYOUT[format];
  const floor = geom.minFont;
  const isStory = format === 'story';
  const titleX = 72;
  const titleY = isStory ? 340 : 112;
  const titleSize = isStory ? 80 : 64;
  const titleMax = isStory ? 680 : 760;
  const right = 1008;
  const scoreLabelY = isStory ? 560 : 280;
  const scoreY = isStory ? 690 : 372;
  const scoreLabelSize = isStory ? 64 : 56;
  const scoreSize = isStory ? 176 : 132;
  const rankY = isStory ? 820 : 446;
  const rankSize = isStory ? 64 : 48;

  drawText(ctx, SHARE_TITLE, titleX, titleY, {
    align: 'left',
    maxWidth: titleMax,
    weight: 900,
    size: titleSize,
    floor,
    color: '#f0fdff',
  });

  drawText(ctx, shareT('share.score', data.locale), titleX, scoreLabelY, {
    align: 'left',
    maxWidth: 340,
    weight: 800,
    size: scoreLabelSize,
    floor,
    color: SHARE_MUTED,
  });

  if (data.newBest) {
    drawText(ctx, shareT('share.newBest', data.locale), right, scoreLabelY, {
      align: 'right',
      maxWidth: 360,
      weight: 900,
      size: scoreLabelSize,
      floor,
      color: '#ffd166',
    });
  }

  drawText(ctx, formatShareScore(data.score), titleX, scoreY, {
    align: 'left',
    maxWidth: isStory ? 850 : 820,
    weight: 900,
    size: scoreSize,
    floor,
    color: '#ffd166',
  });

  drawText(ctx, data.rankLine, titleX, rankY, {
    align: 'left',
    maxWidth: isStory ? 936 : 900,
    weight: 800,
    size: rankSize,
    floor,
    color: SHARE_RANK_COLOR,
  });
}

function drawRows(
  ctx: CanvasRenderingContext2D,
  data: ResolvedShareCardData,
  format: ShareCardFormat,
): void {
  const geom = SHARE_LAYOUT[format];
  const rows = shareRowsFor(data);
  const left = 72;
  const right = 1008;
  for (let i = 0; i < rows.length; i++) {
    const y = geom.rowsY + i * geom.rowsStep;
    drawText(ctx, rows[i].label, left, y, {
      align: 'left',
      maxWidth: 340,
      weight: 800,
      size: geom.rowFont,
      floor: geom.minFont,
      color: SHARE_MUTED,
    });
    drawText(ctx, rows[i].value, right, y, {
      align: 'right',
      maxWidth: 680,
      weight: 900,
      size: geom.rowFont,
      floor: geom.minFont,
      color: SHARE_TEXT,
    });
  }
}

/** Bottom static strip for a cleared normal level run with a valid level number. */
function drawChallengeStrip(
  ctx: CanvasRenderingContext2D,
  data: ResolvedShareCardData,
  format: ShareCardFormat,
): void {
  if (!data.showChallenge || !data.challengeLine) return;
  const box = SHARE_LAYOUT[format].challenge;
  ctx.save();
  roundedRectPath(ctx, box.x, box.y, box.width, box.height, box.radius);
  ctx.fillStyle = SHARE_CHALLENGE_BG;
  ctx.fill();
  roundedRectPath(ctx, box.x, box.y, box.width, box.height, box.radius);
  ctx.strokeStyle = SHARE_CHALLENGE_TEXT;
  ctx.lineWidth = box.stroke;
  ctx.stroke();
  ctx.restore();
  drawText(ctx, data.challengeLine, 540, box.y + box.height / 2, {
    align: 'center',
    maxWidth: box.width - 64,
    weight: 800,
    size: box.font,
    floor: box.minFont,
    color: SHARE_CHALLENGE_TEXT,
  });
}

function drawBody(
  ctx: CanvasRenderingContext2D,
  data: ResolvedShareCardData,
  format: ShareCardFormat,
): void {
  const geom = SHARE_LAYOUT[format];
  const floor = geom.minFont;
  const center = 540;

  if (data.nextStar) {
    drawText(ctx, data.nextStar, center, geom.nextStarY, {
      align: 'center',
      maxWidth: 936,
      weight: 900,
      size: geom.nextStarFont,
      floor,
      color: SHARE_ACCENT,
    });
  }

  if (data.showName) {
    drawText(ctx, data.username, center, geom.nameY, {
      align: 'center',
      maxWidth: 860,
      weight: 800,
      size: geom.nameFont,
      floor,
      color: SHARE_TEXT,
    });
  }

  const footerY = format === 'story' ? 1620 : 980;
  const footerSize = format === 'story' ? 56 : 48;
  drawText(ctx, SHARE_SITE, center, footerY, {
    align: 'center',
    maxWidth: format === 'story' ? 920 : 900,
    weight: 700,
    size: footerSize,
    floor,
    color: '#a5f3fc',
  });
}

/** Draw the card onto an existing 2D context at the fixed size for `format`. */
export function drawShareCard(
  ctx: CanvasRenderingContext2D,
  data: ResolvedShareCardData,
  format: ShareCardFormat = 'square',
): void {
  const actual: ShareCardFormat = format === 'story' ? 'story' : 'square';
  const { width, height } = SHARE_SIZES[actual];
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  drawBackground(ctx, width, height, data.skin);
  drawHeader(ctx, data, actual);
  drawRows(ctx, data, actual);
  drawChallengeStrip(ctx, data, actual);
  drawBody(ctx, data, actual);
  drawSkinBadge(ctx, data, actual);
  ctx.restore();
}

function shareSkinName(skin: SkinDef, locale: ShareLocale): string {
  const key = `skin.${skin.id}.name`;
  const table = locale === 'zh' ? STRINGS.zh : STRINGS.en;
  const localized = table[key];
  return typeof localized === 'string' && localized.trim() !== '' ? localized : skin.name;
}

/**
 * Render the card offscreen and return the canvas plus a PNG data URL.
 * Throws when a 2D canvas is unavailable; callers must show a visible error.
 */
export function renderShareCard(
  data: ShareCardData | null | undefined,
  format?: ShareCardFormat | string,
): ShareCardImage {
  const actualFormat: ShareCardFormat =
    format === 'square' || format === 'story' ? format : readShareFormat();
  const resolved = resolveShareCard(data);
  const { width, height } = SHARE_SIZES[actualFormat];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('NEON DODGE: 2D canvas is not available for the share card.');
  drawShareCard(ctx, resolved, actualFormat);
  const dataUrl = canvas.toDataURL('image/png');
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('NEON DODGE: share card image could not be encoded.');
  }
  return {
    canvas,
    dataUrl,
    width,
    height,
    format: actualFormat,
    skinId: resolved.skinId,
    skinName: shareSkinName(resolved.skin, resolved.locale),
    rarityColor: resolved.rarityColor,
    score: resolved.score,
    best: resolved.best,
    newBest: resolved.newBest,
    rank: resolved.rank,
    mode: resolved.mode,
    modeName: resolved.modeName,
    level: resolved.level,
    stars: resolved.stars,
    nextStar: resolved.nextStar,
    username: resolved.username,
    hideName: resolved.hideName,
  };
}
