/**
 * Code-drawn SHARE CARD renderer.
 *
 * Two fixed sizes: 1080 x 1920 (story) and 1200 x 630 (chat landscape).
 * The card is always a calm still: `drawOrbArt` runs with `reducedMotion: true`
 * at time 0, with no timers, no flashing and no animation loops.
 *
 * Privacy: the card draws only the skin, best score, level badge, site title
 * and URL. The player name is drawn only when a non-empty name is supplied.
 */

import { drawOrbArt, getSkin, type SkinDef } from '../game/skins';
import { SHARE_SITE, SHARE_TITLE } from './shareConfig';
import { formatShareScore, shareT, type ShareLocale } from './shareStrings';

export type ShareCardFormat = 'story' | 'landscape';

export interface ShareCardSize {
  readonly width: number;
  readonly height: number;
}

export const SHARE_SIZES: Readonly<Record<ShareCardFormat, ShareCardSize>> = Object.freeze({
  story: Object.freeze({ width: 1080, height: 1920 }),
  landscape: Object.freeze({ width: 1200, height: 630 }),
});

export interface ShareCardData {
  skinId?: string | null;
  score?: number;
  level?: number;
  /** Optional player name. Drawn only when set and non-empty. */
  username?: string | null;
  locale?: ShareLocale;
}

export interface ResolvedShareCardData {
  skin: SkinDef;
  skinId: string;
  score: number;
  level: number;
  username: string;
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
  score: number;
  level: number;
  username: string;
}

const TAU = Math.PI * 2;
const SCORE_MAX = 1_000_000;
const USERNAME_MAX = 12;
const FONT =
  '"Avenir Next", "Avenir", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function cleanShareUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';
  return Array.from(cleaned).slice(0, USERNAME_MAX).join('').trim();
}

/** Normalize arbitrary data and resolve the skin (missing/unknown ids fall back). */
export function resolveShareCard(data: ShareCardData | null | undefined): ResolvedShareCardData {
  const input = data ?? {};
  const skin = getSkin(input.skinId ?? null);
  const rawScore = Number(input.score);
  const score = Number.isFinite(rawScore) ? clamp(Math.floor(rawScore), 0, SCORE_MAX) : 0;
  const rawLevel = Number(input.level);
  const level = Number.isFinite(rawLevel) ? clamp(Math.floor(rawLevel), 1, 9999) : 1;
  return {
    skin,
    skinId: skin.id,
    score,
    level,
    username: cleanShareUsername(input.username),
    locale: input.locale === 'zh' ? 'zh' : 'en',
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

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.fill();
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number): void {
  ctx.font = `${weight} ${Math.max(8, Math.round(size))}px ${FONT}`;
}

/** Set a font size that keeps `text` inside `maxWidth`. */
function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  preferred: number,
  min = 18,
): number {
  let size = preferred;
  for (let i = 0; i < 60; i++) {
    setFont(ctx, weight, size);
    const width = ctx.measureText(text).width;
    if (!Number.isFinite(width) || width <= maxWidth || size <= min) break;
    size -= Math.max(1, Math.round(size * 0.04));
  }
  return size;
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: {
    align?: CanvasTextAlign;
    maxWidth: number;
    weight: number;
    size: number;
    min?: number;
    color?: string | CanvasGradient;
    glow?: string;
    glowBlur?: number;
  },
): void {
  const size = fitFontSize(ctx, text, options.maxWidth, options.weight, options.size, options.min);
  ctx.save();
  ctx.textAlign = options.align ?? 'center';
  ctx.textBaseline = 'middle';
  setFont(ctx, options.weight, size);
  ctx.fillStyle = options.color ?? '#eef4ff';
  if (options.glow) {
    ctx.shadowColor = options.glow;
    ctx.shadowBlur = options.glowBlur ?? 24;
  }
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  skin: SkinDef,
  glowX: number,
  glowY: number,
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#050818');
  bg.addColorStop(0.48, '#0a1338');
  bg.addColorStop(1, '#02040d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const radius = Math.max(width, height) * 0.62;
  const glow = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, radius);
  glow.addColorStop(0, `rgba(${skin.glow}, 0.32)`);
  glow.addColorStop(0.45, `rgba(${skin.glow}, 0.12)`);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Static neon grid, kept very low contrast so the card stays calm.
  const step = width > height ? 72 : 90;
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 165, 255, 0.075)';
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

  // Deterministic static stars (no animation).
  ctx.save();
  for (let i = 0; i < 32; i++) {
    const sx = (((i * 197 + 53) % 997) / 997) * width;
    const sy = (((i * 331 + 97) % 991) / 991) * height;
    const sr = i % 6 === 0 ? 3.2 : 1.8;
    ctx.globalAlpha = i % 4 === 0 ? 0.55 : 0.3;
    ctx.fillStyle = i % 3 === 0 ? '#a5f3fc' : '#c4b5fd';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Thin rounded frame.
  ctx.save();
  roundedRectPath(ctx, 30, 30, width - 60, height - 60, 42);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.26)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function drawSkin(ctx: CanvasRenderingContext2D, skin: SkinDef, cx: number, cy: number, radius: number): void {
  ctx.save();
  const halo = ctx.createRadialGradient(cx, cy, radius * 0.15, cx, cy, radius * 1.65);
  halo.addColorStop(0, `rgba(${skin.glow}, 0.36)`);
  halo.addColorStop(0.55, `rgba(${skin.glow}, 0.12)`);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.65, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = `rgba(${skin.glow}, 0.32)`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.18, 0, TAU);
  ctx.stroke();

  ctx.translate(cx, cy);
  // Fixed time + reduced motion: same calm still on every device.
  drawOrbArt(ctx, skin, 0, radius, 0, 0, { reducedMotion: true });
  ctx.restore();
}

function drawLevelBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  height: number,
  maxWidth: number,
): void {
  const weight = 800;
  const preferred = height * 0.4;
  const fontSize = fitFontSize(ctx, text, Math.max(40, maxWidth - height * 1.2), weight, preferred, 20);
  setFont(ctx, weight, fontSize);
  const padX = height * 0.55;
  const textWidth = ctx.measureText(text).width;
  const badgeWidth = Math.min(maxWidth, Math.max(height * 2.4, textWidth + padX * 2));
  const left = cx - badgeWidth / 2;
  const top = cy - height / 2;

  ctx.save();
  ctx.fillStyle = 'rgba(34, 211, 238, 0.12)';
  fillRoundedRect(ctx, left, top, badgeWidth, height, height / 2);
  roundedRectPath(ctx, left, top, badgeWidth, height, height / 2);
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  drawText(ctx, text, cx, cy + 1, {
    maxWidth: badgeWidth - height * 0.8,
    weight,
    size: fontSize,
    min: 18,
    color: '#a5f3fc',
    glow: 'rgba(34, 211, 238, 0.4)',
    glowBlur: 14,
  });
}

function drawScore(
  ctx: CanvasRenderingContext2D,
  scoreText: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  maxWidth: number,
  preferred: number,
): void {
  const size = fitFontSize(ctx, scoreText, maxWidth, 900, preferred, 32);
  const gradient = ctx.createLinearGradient(0, y - size * 0.45, 0, y + size * 0.45);
  gradient.addColorStop(0, '#fff8e1');
  gradient.addColorStop(0.52, '#ffd166');
  gradient.addColorStop(1, '#ff9f1c');
  drawText(ctx, scoreText, x, y, {
    align,
    maxWidth,
    weight: 900,
    size,
    min: 32,
    color: gradient,
    glow: 'rgba(255, 197, 61, 0.45)',
    glowBlur: 28,
  });
}

function drawStory(ctx: CanvasRenderingContext2D, data: ResolvedShareCardData): void {
  const { width, height } = SHARE_SIZES.story;
  const cx = width / 2;
  drawBackground(ctx, width, height, data.skin, cx, 770);
  drawSkin(ctx, data.skin, cx, 770, 230);

  const titleGradient = ctx.createLinearGradient(0, 100, 0, 200);
  titleGradient.addColorStop(0, '#f0fdff');
  titleGradient.addColorStop(0.5, '#7deaff');
  titleGradient.addColorStop(1, '#3b82f6');
  drawText(ctx, SHARE_TITLE, cx, 150, {
    maxWidth: 900,
    weight: 900,
    size: 80,
    color: titleGradient,
    glow: 'rgba(34, 211, 238, 0.45)',
    glowBlur: 26,
  });

  if (data.username) {
    drawText(ctx, data.username, cx, 1214, {
      maxWidth: 840,
      weight: 800,
      size: 46,
      min: 24,
      color: '#eef4ff',
    });
  }

  drawText(ctx, shareT('share.best', data.locale), cx, 1312, {
    maxWidth: 800,
    weight: 800,
    size: 34,
    color: '#93a3c8',
  });

  drawScore(ctx, formatShareScore(data.score), cx, 1450, 'center', 920, 182);
  drawLevelBadge(ctx, shareT('share.level', data.locale, { level: data.level }), cx, 1598, 88, 780);

  ctx.save();
  ctx.strokeStyle = 'rgba(130, 165, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(250, 1690);
  ctx.lineTo(830, 1690);
  ctx.stroke();
  ctx.restore();

  drawText(ctx, SHARE_SITE, cx, 1762, {
    maxWidth: 920,
    weight: 700,
    size: 38,
    min: 20,
    color: '#a5f3fc',
  });
}

function drawLandscape(ctx: CanvasRenderingContext2D, data: ResolvedShareCardData): void {
  const { width, height } = SHARE_SIZES.landscape;
  drawBackground(ctx, width, height, data.skin, 250, 315);
  drawSkin(ctx, data.skin, 250, 315, 148);

  const left = 520;
  const maxWidth = 630;
  const titleGradient = ctx.createLinearGradient(0, 60, 0, 140);
  titleGradient.addColorStop(0, '#f0fdff');
  titleGradient.addColorStop(0.5, '#7deaff');
  titleGradient.addColorStop(1, '#3b82f6');
  drawText(ctx, SHARE_TITLE, left, 98, {
    align: 'left',
    maxWidth,
    weight: 900,
    size: 62,
    color: titleGradient,
    glow: 'rgba(34, 211, 238, 0.4)',
    glowBlur: 20,
  });

  if (data.username) {
    drawText(ctx, data.username, left, 156, {
      align: 'left',
      maxWidth,
      weight: 800,
      size: 36,
      min: 22,
      color: '#eef4ff',
    });
  }

  drawText(ctx, shareT('share.best', data.locale), left, 220, {
    align: 'left',
    maxWidth,
    weight: 800,
    size: 26,
    color: '#93a3c8',
  });

  drawScore(ctx, formatShareScore(data.score), left, 326, 'left', maxWidth, 124);

  // Level badge is anchored left in the landscape layout.
  const levelText = shareT('share.level', data.locale, { level: data.level });
  const badgeWeight = 800;
  setFont(ctx, badgeWeight, 28);
  const textWidth = ctx.measureText(levelText).width;
  const badgeWidth = Math.min(maxWidth, Math.max(150, textWidth + 64));
  const badgeX = left;
  const badgeY = 426;
  const badgeH = 62;
  ctx.save();
  ctx.fillStyle = 'rgba(34, 211, 238, 0.12)';
  fillRoundedRect(ctx, badgeX, badgeY, badgeWidth, badgeH, badgeH / 2);
  roundedRectPath(ctx, badgeX, badgeY, badgeWidth, badgeH, badgeH / 2);
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
  drawText(ctx, levelText, badgeX + badgeWidth / 2, badgeY + badgeH / 2 + 1, {
    maxWidth: badgeWidth - 32,
    weight: badgeWeight,
    size: 28,
    min: 16,
    color: '#a5f3fc',
    glow: 'rgba(34, 211, 238, 0.35)',
    glowBlur: 12,
  });

  drawText(ctx, SHARE_SITE, left, 562, {
    align: 'left',
    maxWidth,
    weight: 700,
    size: 30,
    min: 18,
    color: '#a5f3fc',
  });
}

/** Draw the card onto an existing 2D context at the fixed size for `format`. */
export function drawShareCard(
  ctx: CanvasRenderingContext2D,
  data: ResolvedShareCardData,
  format: ShareCardFormat = 'story',
): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (format === 'landscape') drawLandscape(ctx, data);
  else drawStory(ctx, data);
  ctx.restore();
}

/**
 * Render the card offscreen and return the canvas plus a PNG data URL.
 * Throws when a 2D canvas is unavailable; callers must show a visible error.
 */
export function renderShareCard(
  data: ShareCardData | null | undefined,
  format: ShareCardFormat = 'story',
): ShareCardImage {
  const actualFormat: ShareCardFormat = format === 'landscape' ? 'landscape' : 'story';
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
    skinName: resolved.skin.name,
    score: resolved.score,
    level: resolved.level,
    username: resolved.username,
  };
}
