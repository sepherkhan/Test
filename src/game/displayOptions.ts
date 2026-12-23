/**
 * Pass F item 9: text size and higher contrast (display options).
 *
 * Plain keys (also saved in the version 3 save object):
 *   nd.set.textSize  "s" | "m" | "l"   (unknown or missing = "m")
 *   nd.set.contrast  "true" | "false"  (missing or unknown = false)
 *
 * Text size only changes CSS font sizes through --text-scale. It never touches
 * canvas size, hitboxes, speed, timers or the tile grid.
 * Higher contrast swaps colour tokens only (background, panel, text, muted, accent).
 */

import { STORAGE_KEYS } from './config';

export const DISPLAY_KEYS = Object.freeze({
  textSize: STORAGE_KEYS.textSize,
  contrast: STORAGE_KEYS.contrast,
} as const);

export type TextSize = 's' | 'm' | 'l';
export const TEXT_SIZES: readonly TextSize[] = ['s', 'm', 'l'];
export const DEFAULT_TEXT_SIZE: TextSize = 'm';

/** Body text scale: Small, Medium (100%), Large (+15%, the allowed maximum). */
export const TEXT_SIZE_SCALE: Readonly<Record<TextSize, number>> = Object.freeze({
  s: 0.92,
  m: 1,
  l: 1.15,
});

/** Any value other than "s" or "l" becomes Medium ("m"). */
export function normalizeTextSize(value: unknown): TextSize {
  return value === 's' || value === 'l' || value === 'm' ? value : DEFAULT_TEXT_SIZE;
}

export function parseContrast(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return false;
  const raw = value.trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'on';
}

/** Read nd.set.textSize. A missing key uses the fallback; an unknown value is "m". */
export function readStoredTextSize(fallback: TextSize = DEFAULT_TEXT_SIZE): TextSize {
  try {
    const raw = window.localStorage.getItem(DISPLAY_KEYS.textSize);
    if (raw === null) return normalizeTextSize(fallback);
    return normalizeTextSize(raw);
  } catch {
    return normalizeTextSize(fallback);
  }
}

/** Read nd.set.contrast. A missing key uses the fallback; unknown values are false. */
export function readStoredContrast(fallback = false): boolean {
  try {
    const raw = window.localStorage.getItem(DISPLAY_KEYS.contrast);
    if (raw === null) return Boolean(fallback);
    return parseContrast(raw);
  } catch {
    return Boolean(fallback);
  }
}

/** Persist the text size. Returns false when storage refuses the write. */
export function writeStoredTextSize(value: TextSize): boolean {
  try {
    window.localStorage.setItem(DISPLAY_KEYS.textSize, normalizeTextSize(value));
    return true;
  } catch {
    return false;
  }
}

/** Persist the contrast switch. Returns false when storage refuses the write. */
export function writeStoredContrast(value: boolean): boolean {
  try {
    window.localStorage.setItem(DISPLAY_KEYS.contrast, String(Boolean(value)));
    return true;
  } catch {
    return false;
  }
}

export interface DisplayOptions {
  textSize: TextSize;
  contrast: boolean;
}

/** Read both display options from storage, normalizing unknown values. */
export function readDisplayOptions(fallback?: Partial<DisplayOptions>): DisplayOptions {
  return {
    textSize: readStoredTextSize(fallback?.textSize ?? DEFAULT_TEXT_SIZE),
    contrast: readStoredContrast(fallback?.contrast ?? false),
  };
}

/** Apply the dataset flags that CSS uses for text scaling and higher contrast. */
export function applyDisplayOptions(
  options: DisplayOptions,
  html?: HTMLElement | null,
  app?: HTMLElement | null,
): DisplayOptions {
  const textSize = normalizeTextSize(options.textSize);
  const contrast = Boolean(options.contrast);
  const root = html ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (root) {
    root.dataset.textSize = textSize;
    root.dataset.contrast = String(contrast);
  }
  if (app) {
    app.dataset.textSize = textSize;
    app.dataset.contrast = String(contrast);
  }
  return { textSize, contrast };
}
