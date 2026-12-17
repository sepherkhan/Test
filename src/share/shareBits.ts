/**
 * Small localStorage helpers for SHARE CARD V2.
 * Only the two named preference keys are ever written:
 *   nd.shareHideName  default true
 *   nd.shareFormat    "square" (default) or "story"
 */

export const SHARE_PREF_KEYS = Object.freeze({
  hideName: 'nd.shareHideName',
  format: 'nd.shareFormat',
});

export type ShareCardFormat = 'square' | 'story';

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Storage blocked: the current session still works. */
  }
}

function parseBool(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes' || v === 'on') return true;
  if (v === 'false' || v === '0' || v === 'no' || v === 'off') return false;
  return fallback;
}

/** HIDE NAME defaults to true (ON). */
export function readShareHideName(): boolean {
  return parseBool(readRaw(SHARE_PREF_KEYS.hideName), true);
}

export function writeShareHideName(hidden: boolean): void {
  writeRaw(SHARE_PREF_KEYS.hideName, hidden ? 'true' : 'false');
}

/** Last chosen format; defaults to square. */
export function readShareFormat(): ShareCardFormat {
  const raw = readRaw(SHARE_PREF_KEYS.format);
  return raw && raw.trim().toLowerCase() === 'story' ? 'story' : 'square';
}

export function writeShareFormat(format: ShareCardFormat): void {
  writeRaw(SHARE_PREF_KEYS.format, format === 'story' ? 'story' : 'square');
}
