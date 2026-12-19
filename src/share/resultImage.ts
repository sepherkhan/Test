/**
 * PASS I item 3: local result image.
 *
 * One fixed 1080 x 1350 PNG (4:5) drawn in memory on a canvas. Only four
 * colours are used, there is no logo or mascot, no rank, date, name or fake
 * stat, and no save key or network call. Every font size is fixed so Large
 * text and device settings never change the image.
 */

import { SHARE_TITLE } from './shareConfig';
import { dataUrlToBlob } from './shareActions';

export const RESULT_IMAGE_WIDTH = 1080;
export const RESULT_IMAGE_HEIGHT = 1350;
export const RESULT_IMAGE_FILENAME = 'neon-dodge-result.png';
export const RESULT_IMAGE_MIME = 'image/png';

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

export interface ResultImageInput {
  mode?: ResultImageMode | string | null;
  score?: number | null;
  best?: number | null;
  level?: number | null;
}

export interface ResolvedResultImageData {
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
}

export interface ResultImageCanvas {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  width: number;
  height: number;
  filename: string;
  data: ResolvedResultImageData;
}

export type ResultShareOutcome = 'shared' | 'cancelled' | 'unsupported' | 'failed';
export type ResultSaveOutcome = 'shared' | 'cancelled' | 'saved' | 'failed';

const FONT_STACK =
  '"Avenir Next", "Avenir", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
const SCORE_MAX = 1_000_000_000;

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

/** Resolve the real end-card values into the fixed image text. */
export function resolveResultImageData(input: ResultImageInput | null | undefined): ResolvedResultImageData {
  const raw = input ?? {};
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
  return {
    mode,
    modeName,
    level,
    showLevel: level !== null,
    score,
    best,
    wordmark: RESULT_IMAGE_TEXT.wordmark,
    modeLine: modeName,
    levelLine: level !== null ? `Level ${level}` : null,
    scoreLine: `Score ${formatNumber(score)}`,
    bestLine: `Best ${formatNumber(best)}`,
    footer: RESULT_IMAGE_TEXT.footer,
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

/** Draw the fixed static card onto a 1080 x 1350 context. */
export function drawResultImage(
  ctx: CanvasRenderingContext2D,
  data: ResolvedResultImageData,
): void {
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
export function renderResultImage(input: ResultImageInput | null | undefined): ResultImageCanvas {
  if (typeof document === 'undefined') {
    throw new Error('NEON DODGE: document is required for the result image.');
  }
  const data = resolveResultImageData(input);
  const canvas = document.createElement('canvas');
  canvas.width = RESULT_IMAGE_WIDTH;
  canvas.height = RESULT_IMAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('NEON DODGE: 2D canvas is not available for the result image.');
  drawResultImage(ctx, data);
  const dataUrl = canvas.toDataURL('image/png');
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('NEON DODGE: result image could not be encoded.');
  }
  return {
    canvas,
    dataUrl,
    width: RESULT_IMAGE_WIDTH,
    height: RESULT_IMAGE_HEIGHT,
    filename: RESULT_IMAGE_FILENAME,
    data,
  };
}

/** Make the share/download File with the fixed filename. Null when encoding fails. */
export function makeResultFile(dataUrl: string): File | null {
  try {
    if (typeof File === 'undefined') return null;
    const blob = dataUrlToBlob(dataUrl);
    return new File([blob], RESULT_IMAGE_FILENAME, { type: RESULT_IMAGE_MIME });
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
    anchor.download = RESULT_IMAGE_FILENAME;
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
export async function saveResultImage(input: ResultImageInput | null | undefined): Promise<ResultSaveOutcome> {
  let image: ResultImageCanvas;
  try {
    image = renderResultImage(input);
  } catch {
    return 'failed';
  }
  try {
    const file = makeResultFile(image.dataUrl);
    if (file && canShareResultFile(file)) {
      const shareOutcome = await shareResultFile(file);
      if (shareOutcome === 'shared') return 'shared';
      if (shareOutcome === 'cancelled') return 'cancelled';
      // Unsupported or failed share: try the calm local save path.
    }
    const ok = await downloadResultImage(image.dataUrl, image.canvas);
    return ok ? 'saved' : 'failed';
  } catch {
    return 'failed';
  }
}
