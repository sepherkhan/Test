/**
 * PASS I item 3: local result image.
 *
 * One fixed 1080 x 1350 PNG (4:5) drawn in memory on a canvas. Only four
 * colours are used, there is no logo or mascot, no rank, date, name or fake
 * stat, and no save key or network call. Every font size is fixed so Large
 * text and device settings never change the image.
 *
 * PASS L item 12 extends the same local generator with two extra formats:
 * Square 1080 x 1080 (900 x 900 safe box, 90 px margin) and Story 1080 x 1920
 * (900 x 1200 safe box at x 90..990, y 250..1450). The classic 1080 x 1350
 * card is unchanged. The new cards have no link, QR code, URL, browser line or
 * hosted asset. Every pixel is drawn locally with system fonts only.
 */

import { SHARE_TITLE } from './shareConfig';
import { dataUrlToBlob } from './shareActions';
import { getSkin, isSkinId, STARTER_SKIN_ID, type SkinDef } from '../game/skins';

export const RESULT_IMAGE_WIDTH = 1080;
export const RESULT_IMAGE_HEIGHT = 1350;
export const RESULT_IMAGE_FILENAME = 'neon-dodge-result.png';
export const RESULT_IMAGE_MIME = 'image/png';

export type ResultImageFormat = 'classic' | 'square' | 'story';

export interface ResultImageSize {
  readonly width: number;
  readonly height: number;
}

export interface ResultImageSafeBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Fixed pixel sizes. The renderer always draws at these sizes, never at DPR. */
export const RESULT_IMAGE_FORMATS: Readonly<Record<ResultImageFormat, ResultImageSize>> = Object.freeze({
  classic: Object.freeze({ width: 1080, height: 1350 }),
  square: Object.freeze({ width: 1080, height: 1080 }),
  story: Object.freeze({ width: 1080, height: 1920 }),
});

/** Alias used by tests and callers that prefer a size-named table. */
export const RESULT_IMAGE_SIZES = RESULT_IMAGE_FORMATS;

/** Text must stay inside these boxes so chat and story controls never crop copy. */
export const RESULT_IMAGE_SAFE_BOXES: Readonly<Partial<Record<ResultImageFormat, ResultImageSafeBox>>> = Object.freeze({
  square: Object.freeze({ x: 90, y: 90, width: 900, height: 900 }),
  story: Object.freeze({ x: 90, y: 250, width: 900, height: 1200 }),
});

export const RESULT_IMAGE_COLORS = Object.freeze({
  background: '#0B0A1F',
  panel: '#1F1A42',
  accent: '#35F2FF',
  text: '#F4F1FF',
} as const);

export const RESULT_IMAGE_TEXT = Object.freeze({
  wordmark: 'NEON DODGE',
  footer: 'Made on this device. No account.',
});

export const RESULT_CARD_TEXT = Object.freeze({
  gameNameEn: 'NEON DODGE',
  gameNameZh: '霓虹闪避',
} as const);

export const RESULT_IMAGE_FORMAT_LABELS = Object.freeze({
  en: Object.freeze({ square: 'Square', story: 'Story' }),
  zh: Object.freeze({ square: '方形', story: '故事' }),
} as const);

export const RESULT_CARD_COPY = Object.freeze({
  en: Object.freeze({
    score: 'Score',
    level: (level: number): string => `Level ${level}`,
    challenge: 'Try this level',
  }),
  zh: Object.freeze({
    score: '分数',
    level: (level: number): string => `第 ${level} 关`,
    challenge: '试试这一关',
  }),
});

export const RESULT_SHEET_COPY = Object.freeze({
  en: Object.freeze({
    title: 'Share result',
    share: 'Share result',
    save: 'Save image',
    close: 'Close',
    closeLabel: 'Close share result',
    formatsLabel: 'Card format',
    shared: 'Shared.',
    steps: 'Tap Share result, then Share. Or touch and hold the picture to save it to Photos.',
    imageAlt: 'NEON DODGE result card',
    summary: 'NEON DODGE · {mode} · Score {score} · Best {best}',
  }),
  zh: Object.freeze({
    title: '分享成绩',
    share: '分享成绩',
    save: '保存图片',
    close: '关闭',
    closeLabel: '关闭分享结果',
    formatsLabel: '卡片格式',
    shared: '已分享。',
    steps: '点“分享成绩”，再点“分享”。也可以长按图片，存到相册。',
    imageAlt: 'NEON DODGE 成绩图片',
    summary: 'NEON DODGE · {mode} · 分数 {score} · 最佳 {best}',
  }),
});

export type ResultSheetCopy = { [K in keyof (typeof RESULT_SHEET_COPY)['en']]: string };

export const RESULT_MODE_NAMES = Object.freeze({
  campaign: 'Campaign',
  infinite: 'Infinite',
  practice: 'Practice',
  daily: 'Daily Challenge',
} as const);

export type ResultImageMode = keyof typeof RESULT_MODE_NAMES;
export type ResultSaveLocale = 'en' | 'zh';

export const RESULT_SAVE_COPY: Readonly<
  Record<ResultSaveLocale, Readonly<{ button: string; failure: string }>>
> = Object.freeze({
  en: Object.freeze({
    button: 'Save result image',
    failure: 'Could not save the image. Your result is still on this screen.',
  }),
  zh: Object.freeze({
    button: '保存成绩图片',
    failure: '无法保存图片。本局成绩仍显示在此页面。',
  }),
});

interface ChallengeStripInput {
  show?: boolean;
  label?: string;
  level?: number | null;
}

export interface ResultImageInput {
  mode?: ResultImageMode | string | null;
  score?: number | null;
  best?: number | null;
  level?: number | null;
  /** Default classic keeps the existing 1080 x 1350 export unchanged. */
  format?: ResultImageFormat | string | null;
  locale?: ResultSaveLocale | string | null;
  username?: string | null;
  playerName?: string | null;
  /** Same privacy rule as the current share card: hidden when true. */
  hideName?: boolean | null;
  skinId?: string | null;
  equippedSkinId?: string | null;
  owned?: readonly string[] | null;
  ownedSkinIds?: readonly string[] | null;
  /** True only for a cleared level run. */
  cleared?: boolean | null;
  levelCleared?: boolean | null;
  runCleared?: boolean | null;
  isCleared?: boolean | null;
  clearedLevel?: boolean | null;
  showChallengeStrip?: boolean | null;
  challengeStrip?: boolean | ChallengeStripInput | null;
  challenge?: boolean | ChallengeStripInput | null;
  challengeLevel?: number | null;
  /** Optional real date override; omitted means the local date right now. */
  date?: Date | number | string | null;
}

export interface ResolvedResultImageData {
  format: ResultImageFormat;
  locale: ResultSaveLocale;
  mode: ResultImageMode;
  modeName: string;
  level: number | null;
  showLevel: boolean;
  score: number;
  best: number;
  wordmark: string;
  modeLine: string;
  levelLine: string | null;
  scoreLine: string;
  bestLine: string;
  footer: string;
  gameNameEn: string;
  gameNameZh: string;
  scoreLabel: string;
  scoreValue: string;
  levelLabel: string | null;
  date: string;
  playerName: string;
  challengeLabel: string | null;
  challengeLevelLabel: string | null;
  challengeLevel: number | null;
  showChallengeStrip: boolean;
  skinId: string;
  silhouetteSkinId: string;
  skinFallback: boolean;
}

export interface ResultImageCanvas {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  width: number;
  height: number;
  filename: string;
  format: ResultImageFormat;
  data: ResolvedResultImageData;
}

export type ResultShareOutcome = 'shared' | 'cancelled' | 'unsupported' | 'failed';
export type ResultSaveOutcome = 'shared' | 'cancelled' | 'saved' | 'failed';

const FONT_STACK =
  '"Avenir Next", "Avenir", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
/** System UI Latin first, then PingFang SC and other local CJK fallbacks. */
const CARD_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const SCORE_MAX = 1_000_000_000;
const NAME_MAX = 16;
const TAU = Math.PI * 2;

type ShareNavigator = Navigator & {
  share?: (data: { files: File[]; title: string }) => Promise<void>;
  canShare?: (data?: { files?: File[] }) => boolean;
};

function shareNavigator(): ShareNavigator | null {
  try {
    if (typeof navigator === 'undefined') return null;
    return navigator as ShareNavigator;
  } catch {
    return null;
  }
}

export function normalizeResultFormat(raw: unknown): ResultImageFormat | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/[\s_-]/g, '');
  if (key === 'square' || key === '1:1' || key === '11') return 'square';
  if (key === 'story' || key === '9:16' || key === '916') return 'story';
  if (key === 'classic' || key === 'card' || key === '45' || key === '4:5') return 'classic';
  return null;
}

export function resolveResultImageFormat(
  input?: ResultImageInput | null,
  formatOverride?: ResultImageFormat | string | null,
): ResultImageFormat {
  return normalizeResultFormat(formatOverride) ?? normalizeResultFormat(input?.format) ?? 'classic';
}

export function resultImageSize(format?: ResultImageFormat | string | null): ResultImageSize {
  const actual = normalizeResultFormat(format) ?? 'classic';
  return RESULT_IMAGE_FORMATS[actual];
}

export function resultImageFilename(format?: ResultImageFormat | string | null): string {
  const actual = normalizeResultFormat(format) ?? 'classic';
  if (actual === 'square') return 'neon-dodge-result-square.png';
  if (actual === 'story') return 'neon-dodge-result-story.png';
  return RESULT_IMAGE_FILENAME;
}

function resolveLocale(raw: unknown): ResultSaveLocale {
  if (typeof raw === 'string' && raw.trim().toLowerCase().startsWith('zh')) return 'zh';
  return 'en';
}

export function normalizeResultMode(raw: unknown): ResultImageMode {
  if (typeof raw !== 'string') return 'infinite';
  const key = raw.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (key === 'campaign' || key === 'level') return 'campaign';
  if (key === 'practice') return 'practice';
  if (key === 'daily' || key === 'dailychallenge') return 'daily';
  return 'infinite';
}

function clampScore(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(SCORE_MAX, Math.floor(n)));
}

function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

/** Local calendar date YYYY-MM-DD. Never uses UTC, so it cannot roll over early or late. */
export function formatLocalResultDate(date: Date | number = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return formatLocalResultDate(new Date());
  const year = String(d.getFullYear()).padStart(4, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function resolveResultDate(raw: Date | number | string | null | undefined): string {
  if (raw instanceof Date || typeof raw === 'number') return formatLocalResultDate(raw);
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw.trim();
  return formatLocalResultDate(new Date());
}

/** Cap a player name at 16 code points and add an ellipsis on overflow. */
export function truncateResultPlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';
  const chars = Array.from(cleaned);
  if (chars.length <= NAME_MAX) return chars.join('');
  return `${chars.slice(0, NAME_MAX - 1).join('').trimEnd()}…`;
}

function resolvePlayerName(input: ResultImageInput, locale: ResultSaveLocale): string {
  if (input.hideName === true) return '';
  const raw =
    typeof input.username === 'string'
      ? input.username
      : typeof input.playerName === 'string'
        ? input.playerName
        : '';
  return truncateResultPlayerName(raw) || (locale === 'zh' ? '玩家' : 'Player');
}

function resolveResultSkin(input: ResultImageInput): {
  skin: SkinDef;
  skinId: string;
  silhouetteSkinId: string;
  skinFallback: boolean;
} {
  const starter = getSkin(STARTER_SKIN_ID);
  const rawId =
    typeof input.skinId === 'string' && input.skinId.trim()
      ? input.skinId.trim()
      : typeof input.equippedSkinId === 'string' && input.equippedSkinId.trim()
        ? input.equippedSkinId.trim()
        : '';
  const ownedList = Array.isArray(input.ownedSkinIds)
    ? input.ownedSkinIds
    : Array.isArray(input.owned)
      ? input.owned
      : null;
  const owned = ownedList
    ? new Set(ownedList.filter((id): id is string => typeof id === 'string' && isSkinId(id)))
    : null;

  if (!rawId) {
    return { skin: starter, skinId: starter.id, silhouetteSkinId: starter.id, skinFallback: false };
  }
  if (!isSkinId(rawId)) {
    return { skin: starter, skinId: starter.id, silhouetteSkinId: starter.id, skinFallback: true };
  }
  const requested = getSkin(rawId);
  if (requested.id === STARTER_SKIN_ID) {
    return { skin: starter, skinId: starter.id, silhouetteSkinId: starter.id, skinFallback: false };
  }
  const tier = requested.collectionTier ?? requested.character?.tier ?? 'common';
  const allowed = owned ? owned.has(requested.id) : tier !== 'secret';
  if (!allowed) {
    return { skin: starter, skinId: starter.id, silhouetteSkinId: starter.id, skinFallback: true };
  }
  return {
    skin: requested,
    skinId: requested.id,
    silhouetteSkinId: requested.id,
    skinFallback: false,
  };
}

function clearedLevelState(input: ResultImageInput): boolean | null {
  const flags = [
    input.cleared,
    input.levelCleared,
    input.runCleared,
    input.isCleared,
    input.clearedLevel,
  ];
  if (flags.some((value) => value === true)) return true;
  if (flags.some((value) => value === false)) return false;
  return null;
}

function explicitChallengeStripFlag(input: ResultImageInput): boolean | null {
  if (typeof input.showChallengeStrip === 'boolean') return input.showChallengeStrip;
  for (const raw of [input.challengeStrip, input.challenge]) {
    if (typeof raw === 'boolean') return raw;
    if (raw && typeof raw === 'object' && typeof raw.show === 'boolean') return raw.show;
    if (raw && typeof raw === 'object' && (typeof raw.label === 'string' || typeof raw.level === 'number')) {
      return true;
    }
  }
  return null;
}

function resolveChallengeLevel(input: ResultImageInput, runLevel: number | null): number | null {
  const raw = Math.trunc(Number(input.challengeLevel));
  if (Number.isFinite(raw) && raw >= 1 && raw <= 1000) return raw;
  const nested = input.challengeStrip ?? input.challenge;
  if (nested && typeof nested === 'object') {
    const n = Math.trunc(Number(nested.level));
    if (Number.isFinite(n) && n >= 1 && n <= 1000) return n;
  }
  return runLevel;
}

/** Resolve the real end-card values into the fixed image text. */
export function resolveResultImageData(
  input: ResultImageInput | null | undefined,
  formatOverride?: ResultImageFormat | string | null,
): ResolvedResultImageData {
  const raw = input ?? {};
  const format = resolveResultImageFormat(raw, formatOverride);
  const locale = resolveLocale(raw.locale);
  const mode = normalizeResultMode(raw.mode);
  const score = clampScore(raw.score);
  const best = clampScore(raw.best);
  const levelRaw = Math.trunc(Number(raw.level));
  const hasLevel =
    (mode === 'campaign' || mode === 'practice') &&
    Number.isFinite(levelRaw) &&
    levelRaw >= 1 &&
    levelRaw <= 1000;
  const level = hasLevel ? levelRaw : null;
  const modeName = RESULT_MODE_NAMES[mode];
  const copy = RESULT_CARD_COPY[locale];
  const skin = resolveResultSkin(raw);

  const levelRule = (mode === 'campaign' || mode === 'practice') && level !== null;
  const cleared = clearedLevelState(raw);
  const explicitStrip = explicitChallengeStripFlag(raw);
  // Item 8's decision is accepted through the explicit flag or the cleared-run flag.
  // A cleared level run is always required, and an explicit false always hides it.
  const showChallengeStrip =
    levelRule &&
    explicitStrip !== false &&
    (cleared === true || (cleared === null && explicitStrip === true));
  const challengeLevel = showChallengeStrip ? resolveChallengeLevel(raw, level) : null;
  const scoreValue = formatNumber(score);
  const gameNameEn = RESULT_CARD_TEXT.gameNameEn;
  const gameNameZh = RESULT_CARD_TEXT.gameNameZh;
  const levelLabel = level !== null ? copy.level(level) : null;

  return {
    format,
    locale,
    mode,
    modeName,
    level,
    showLevel: level !== null,
    score,
    best,
    wordmark: RESULT_IMAGE_TEXT.wordmark,
    modeLine: modeName,
    levelLine: level !== null ? `Level ${level}` : null,
    scoreLine: `Score ${scoreValue}`,
    bestLine: `Best ${formatNumber(best)}`,
    footer: RESULT_IMAGE_TEXT.footer,
    gameNameEn,
    gameNameZh,
    scoreLabel: copy.score,
    scoreValue,
    levelLabel,
    date: resolveResultDate(raw.date),
    playerName: resolvePlayerName(raw, locale),
    challengeLabel: showChallengeStrip ? copy.challenge : null,
    challengeLevelLabel:
      challengeLevel !== null
        ? locale === 'zh'
          ? `第 ${challengeLevel} 关`
          : `Level ${challengeLevel}`
        : null,
    challengeLevel,
    showChallengeStrip,
    skinId: skin.skinId,
    silhouetteSkinId: skin.silhouetteSkinId,
    skinFallback: skin.skinFallback,
  };
}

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

function drawCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  y: number,
  size: number,
  weight: number,
): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
  ctx.fillStyle = RESULT_IMAGE_COLORS.text;
  ctx.fillText(text, RESULT_IMAGE_WIDTH / 2, y);
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* PASS L item 12: Square and Story safe-box cards                            */
/* -------------------------------------------------------------------------- */

interface FittedTextOptions {
  x: number;
  y: number;
  maxWidth: number;
  weight: number;
  size: number;
  floor: number;
  color: string;
  align?: CanvasTextAlign;
}

function setCardFont(ctx: CanvasRenderingContext2D, weight: number, size: number): void {
  ctx.font = `${weight} ${Math.max(10, Math.round(size))}px ${CARD_FONT_STACK}`;
}

function estimateTextWidth(text: string, size: number): number {
  let units = 0;
  for (const ch of Array.from(text)) {
    const code = ch.codePointAt(0) ?? 0;
    units += code > 0x2e80 ? 1 : code === 0x20 ? 0.32 : 0.58;
  }
  return units * size;
}

function measureCardText(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number): number {
  try {
    if (typeof ctx.measureText === 'function') {
      setCardFont(ctx, weight, size);
      const width = ctx.measureText(text).width;
      if (Number.isFinite(width)) return width;
    }
  } catch {
    /* Fall through to the conservative estimate. */
  }
  return estimateTextWidth(text, size);
}

function fitCardFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  preferred: number,
  floor: number,
): number {
  let size = Math.max(floor, preferred);
  for (let i = 0; i < 100; i++) {
    const width = measureCardText(ctx, text, weight, size);
    if (width <= maxWidth || size <= floor) break;
    size = Math.max(floor, size - Math.max(1, Math.round(size * 0.05)));
  }
  return size;
}

function drawCardText(ctx: CanvasRenderingContext2D, text: string, options: FittedTextOptions): number {
  if (!text) return 0;
  const size = fitCardFont(ctx, text, options.maxWidth, options.weight, options.size, options.floor);
  ctx.save();
  ctx.textAlign = options.align ?? 'center';
  ctx.textBaseline = 'middle';
  setCardFont(ctx, options.weight, size);
  ctx.fillStyle = options.color;
  ctx.fillText(text, options.x, options.y);
  ctx.restore();
  return size;
}

function drawSkinSilhouette(
  ctx: CanvasRenderingContext2D,
  skin: SkinDef,
  cx: number,
  cy: number,
  radius: number,
): void {
  const deep = skin.body[2] || skin.body[1] || '#1F1A42';
  const main = skin.body[1] || skin.arcMain || '#35F2FF';
  const edge = skin.body[0] || skin.rim || '#F4F1FF';

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = deep;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = 0.5;
  ctx.fillStyle = main;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.72, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = edge;
  ctx.lineWidth = Math.max(3, radius * 0.045);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.stroke();

  // Simple static highlight so the silhouette still reads as a character.
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#F4F1FF';
  ctx.beginPath();
  ctx.arc(cx - radius * 0.26, cy - radius * 0.3, radius * 0.16, 0, TAU);
  ctx.fill();
  ctx.restore();
}

interface SafeCardLayout {
  safe: ResultImageSafeBox;
  gameNameEnY: number;
  gameNameEnSize: number;
  gameNameZhY: number;
  gameNameZhSize: number;
  lineY: number;
  scoreCenterX: number;
  scoreLabelY: number;
  scoreLabelSize: number;
  scoreY: number;
  scoreSize: number;
  levelY: number;
  levelSize: number;
  silhouette: { cx: number; cy: number; radius: number };
  nameY: number;
  dateY: number;
  nameSize: number;
  dateSize: number;
  stripTitleY: number;
  stripLevelY: number;
  stripTitleSize: number;
  stripLevelSize: number;
}

function safeCardLayout(format: 'square' | 'story'): SafeCardLayout {
  if (format === 'story') {
    return {
      safe: RESULT_IMAGE_SAFE_BOXES.story!,
      gameNameEnY: 372,
      gameNameEnSize: 78,
      gameNameZhY: 468,
      gameNameZhSize: 60,
      lineY: 530,
      scoreCenterX: 450,
      scoreLabelY: 618,
      scoreLabelSize: 52,
      scoreY: 748,
      scoreSize: 156,
      levelY: 900,
      levelSize: 60,
      silhouette: { cx: 840, cy: 790, radius: 118 },
      nameY: 1150,
      dateY: 1260,
      nameSize: 58,
      dateSize: 46,
      stripTitleY: 1332,
      stripLevelY: 1404,
      stripTitleSize: 42,
      stripLevelSize: 48,
    };
  }
  return {
    safe: RESULT_IMAGE_SAFE_BOXES.square!,
    gameNameEnY: 172,
    gameNameEnSize: 60,
    gameNameZhY: 238,
    gameNameZhSize: 48,
    lineY: 286,
    scoreCenterX: 450,
    scoreLabelY: 370,
    scoreLabelSize: 44,
    scoreY: 470,
    scoreSize: 112,
    levelY: 574,
    levelSize: 50,
    silhouette: { cx: 836, cy: 478, radius: 92 },
    nameY: 770,
    dateY: 838,
    nameSize: 44,
    dateSize: 38,
    stripTitleY: 894,
    stripLevelY: 950,
    stripTitleSize: 34,
    stripLevelSize: 40,
  };
}

function drawSafeResultCard(
  ctx: CanvasRenderingContext2D,
  data: ResolvedResultImageData,
  format: 'square' | 'story',
  skin: SkinDef,
): void {
  const { width, height } = RESULT_IMAGE_FORMATS[format];
  const layout = safeCardLayout(format);
  const safe = layout.safe;
  const { background, panel, accent, text } = RESULT_IMAGE_COLORS;
  const centerX = safe.x + safe.width / 2;
  const maxTextWidth = safe.width - 120;

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = panel;
  roundedRectPath(ctx, safe.x, safe.y, safe.width, safe.height, 24);
  ctx.fill();

  // Top zone: game name EN and zh, stacked.
  drawCardText(ctx, data.gameNameEn, {
    x: centerX,
    y: layout.gameNameEnY,
    maxWidth: maxTextWidth,
    weight: 900,
    size: layout.gameNameEnSize,
    floor: 28,
    color: text,
  });
  drawCardText(ctx, data.gameNameZh, {
    x: centerX,
    y: layout.gameNameZhY,
    maxWidth: maxTextWidth,
    weight: 800,
    size: layout.gameNameZhSize,
    floor: 24,
    color: text,
  });

  ctx.fillStyle = accent;
  ctx.fillRect(centerX - 120, layout.lineY, 240, 5);

  // Middle zone: real score and optional level, plus the current skin silhouette.
  drawSkinSilhouette(ctx, skin, layout.silhouette.cx, layout.silhouette.cy, layout.silhouette.radius);
  drawCardText(ctx, data.scoreLabel, {
    x: layout.scoreCenterX,
    y: layout.scoreLabelY,
    maxWidth: 520,
    weight: 800,
    size: layout.scoreLabelSize,
    floor: 24,
    color: RESULT_IMAGE_COLORS.text,
  });
  drawCardText(ctx, data.scoreValue, {
    x: layout.scoreCenterX,
    y: layout.scoreY,
    maxWidth: 520,
    weight: 900,
    size: layout.scoreSize,
    floor: 44,
    color: accent,
  });
  if (data.levelLabel) {
    drawCardText(ctx, data.levelLabel, {
      x: layout.scoreCenterX,
      y: layout.levelY,
      maxWidth: 520,
      weight: 800,
      size: layout.levelSize,
      floor: 24,
      color: text,
    });
  }

  // Bottom zone: optional name, real local date, and the item 8 strip when shown.
  const bottomNameY = data.showChallengeStrip ? layout.nameY - 34 : layout.nameY;
  const bottomDateY = data.showChallengeStrip ? layout.dateY - 34 : layout.dateY;
  if (data.playerName) {
    drawCardText(ctx, data.playerName, {
      x: centerX,
      y: bottomNameY,
      maxWidth: maxTextWidth,
      weight: 800,
      size: layout.nameSize,
      floor: 22,
      color: text,
    });
  }
  drawCardText(ctx, data.date, {
    x: centerX,
    y: bottomDateY,
    maxWidth: 520,
    weight: 700,
    size: layout.dateSize,
    floor: 22,
    color: '#AFC0E8',
  });

  if (data.showChallengeStrip && data.challengeLabel && data.challengeLevelLabel) {
    drawCardText(ctx, data.challengeLabel, {
      x: centerX,
      y: layout.stripTitleY,
      maxWidth: 620,
      weight: 800,
      size: layout.stripTitleSize,
      floor: 22,
      color: '#AFC0E8',
    });
    drawCardText(ctx, data.challengeLevelLabel, {
      x: centerX,
      y: layout.stripLevelY,
      maxWidth: 620,
      weight: 900,
      size: layout.stripLevelSize,
      floor: 24,
      color: accent,
    });
  }

  ctx.restore();
}

/** Draw the fixed static card onto the matching fixed-size context. */
export function drawResultImage(
  ctx: CanvasRenderingContext2D,
  data: ResolvedResultImageData,
  format?: ResultImageFormat | string | null,
): void {
  const actual = normalizeResultFormat(format) ?? normalizeResultFormat(data.format) ?? 'classic';
  if (actual === 'square' || actual === 'story') {
    const resolvedSkin = resolveResultSkin({
      skinId: data.skinId,
      ownedSkinIds: [data.skinId],
    });
    drawSafeResultCard(ctx, data, actual, resolvedSkin.skin);
    return;
  }

  // Existing 1080 x 1350 card: unchanged pixels and text order.
  const { background, panel, accent } = RESULT_IMAGE_COLORS;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, RESULT_IMAGE_WIDTH, RESULT_IMAGE_HEIGHT);

  ctx.fillStyle = panel;
  roundedRectPath(ctx, 90, 90, 900, 1170, 24);
  ctx.fill();

  drawCenteredText(ctx, data.wordmark, 246, 72, 900);

  ctx.fillStyle = accent;
  ctx.fillRect(390, 300, 300, 6);

  drawCenteredText(ctx, data.modeLine, 438, 64, 800);
  if (data.levelLine) {
    drawCenteredText(ctx, data.levelLine, 532, 52, 700);
  }
  drawCenteredText(ctx, data.scoreLine, 760, 92, 900);
  drawCenteredText(ctx, data.bestLine, 900, 60, 700);
  drawCenteredText(ctx, data.footer, 1190, 34, 500);
  ctx.restore();
}

/** Render the in-memory PNG and return the canvas plus its data URL. */
export function renderResultImage(
  input: ResultImageInput | null | undefined,
  format?: ResultImageFormat | string | null,
): ResultImageCanvas {
  if (typeof document === 'undefined') {
    throw new Error('NEON DODGE: document is required for the result image.');
  }
  const actual = resolveResultImageFormat(input, format);
  const data = resolveResultImageData(input, actual);
  const { width, height } = RESULT_IMAGE_FORMATS[actual];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('NEON DODGE: 2D canvas is not available for the result image.');
  drawResultImage(ctx, data, actual);
  const dataUrl = canvas.toDataURL('image/png');
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('NEON DODGE: result image could not be encoded.');
  }
  return {
    canvas,
    dataUrl,
    width,
    height,
    filename: resultImageFilename(actual),
    format: actual,
    data,
  };
}

/** Make the share/download File with the format filename. Null when encoding fails. */
export function makeResultFile(
  dataUrl: string,
  format?: ResultImageFormat | string | null,
): File | null {
  try {
    if (typeof File === 'undefined') return null;
    const blob = dataUrlToBlob(dataUrl);
    return new File([blob], resultImageFilename(format), { type: RESULT_IMAGE_MIME });
  } catch {
    return null;
  }
}

/** True only when the browser can share this exact PNG file. */
export function canShareResultFile(file: File | null | undefined): boolean {
  if (!file) return false;
  const nav = shareNavigator();
  try {
    if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
    return nav.canShare.call(nav, { files: [file] }) === true;
  } catch {
    return false;
  }
}

/** Open the system share sheet with the PNG. Cancel is quiet; nothing throws. */
export async function shareResultFile(file: File): Promise<ResultShareOutcome> {
  const nav = shareNavigator();
  if (!canShareResultFile(file) || !nav) return 'unsupported';
  try {
    await nav.share!.call(nav, { files: [file], title: SHARE_TITLE });
    return 'shared';
  } catch (error) {
    const name =
      error && typeof error === 'object' && 'name' in error
        ? String((error as { name?: unknown }).name ?? '')
        : '';
    return name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

function canvasToPngBlob(canvas: HTMLCanvasElement | null | undefined): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    let settled = false;
    try {
      canvas.toBlob((blob) => {
        if (settled) return;
        settled = true;
        resolve(blob && typeof blob === 'object' ? blob : null);
      }, RESULT_IMAGE_MIME);
    } catch {
      if (!settled) resolve(null);
    }
  });
}

/** Open the PNG in the same tab so the player can long-press and save it. */
function openResultImageInSameTab(dataUrl: string): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.open !== 'function') return false;
    const opened = window.open(dataUrl, '_self');
    return opened !== null;
  } catch {
    return false;
  }
}

/**
 * Fallback save: canvas.toBlob + <a download="neon-dodge-result.png">.
 * If the click fails, open the image in the same tab for long-press save.
 * Returns false only when both paths fail. Never throws and starts no timer.
 */
export async function downloadResultImage(
  dataUrl: string,
  canvas?: HTMLCanvasElement | null,
  format?: ResultImageFormat | string | null,
): Promise<boolean> {
  try {
    if (typeof document === 'undefined') return openResultImageInSameTab(dataUrl);
    let href = dataUrl || '';
    const blob = await canvasToPngBlob(canvas);
    if (blob) {
      try {
        if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          href = URL.createObjectURL(blob);
        }
      } catch {
        /* Use the PNG data URL when object URLs are blocked. */
      }
    }
    if (!href) return openResultImageInSameTab(dataUrl);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = resultImageFilename(format);
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    try {
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      return true;
    } catch {
      try {
        anchor.remove();
      } catch {
        /* Ignore cleanup failure. */
      }
      return openResultImageInSameTab(dataUrl);
    }
  } catch {
    return openResultImageInSameTab(dataUrl);
  }
}

/**
 * One tap: render in memory, try file Web Share when supported, otherwise use
 * the download fallback. Cancel is quiet. Never throws.
 */
export async function saveResultImage(
  input: ResultImageInput | null | undefined,
  format?: ResultImageFormat | string | null,
): Promise<ResultSaveOutcome> {
  const actual = resolveResultImageFormat(input, format);
  let image: ResultImageCanvas;
  try {
    image = renderResultImage(input, actual);
  } catch {
    return 'failed';
  }
  try {
    const file = makeResultFile(image.dataUrl, actual);
    if (file && canShareResultFile(file)) {
      const shareOutcome = await shareResultFile(file);
      if (shareOutcome === 'shared') return 'shared';
      if (shareOutcome === 'cancelled') return 'cancelled';
      // Unsupported or failed share: try the calm local save path.
    }
    const ok = await downloadResultImage(image.dataUrl, image.canvas, actual);
    return ok ? 'saved' : 'failed';
  } catch {
    return 'failed';
  }
}
