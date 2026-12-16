/**
 * Guarded side effects for the SHARE CARD UI: clipboard, download and Web Share.
 * Nothing here throws to the caller. Every helper reports success or failure so
 * the UI can show a visible status instead of failing silently.
 */

import { SHARE_MIME, SHARE_TITLE, SHARE_URL } from './shareConfig';

export type ShareOutcome = 'shared' | 'cancelled' | 'unsupported' | 'failed';

interface FileSharePayload {
  files: File[];
  title: string;
  text: string;
}

type ShareNavigator = Navigator & {
  share?: (data: FileSharePayload) => Promise<void>;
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

/** Decode a base64 PNG data URL into a Blob. Throws on malformed input. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(String(dataUrl));
  if (!match || !match[2]) throw new Error('Invalid base64 image data URL.');
  const mime = match[1] || SHARE_MIME;
  const payload = (match[3] || '').replace(/\s+/g, '');
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Build a File for the Web Share API. Returns null when unavailable or malformed. */
export function makeShareFile(image: {
  dataUrl: string;
  width: number;
  height: number;
  skinId?: string;
}): File | null {
  try {
    if (typeof File === 'undefined') return null;
    const skin = String(image.skinId || 'card').replace(/[^a-zA-Z0-9_-]/g, '-');
    const blob = dataUrlToBlob(image.dataUrl);
    return new File([blob], `neon-dodge-${skin}-${image.width}x${image.height}.png`, { type: SHARE_MIME });
  } catch {
    return null;
  }
}

/** True only when the browser supports Web Share with files for this exact file. */
export function canShareFile(file: File | null | undefined): boolean {
  if (!file) return false;
  const nav = shareNavigator();
  try {
    if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
    return nav.canShare.call(nav, { files: [file] }) === true;
  } catch {
    return false;
  }
}

/** Call navigator.share with a file, guarded for missing APIs, throws and user cancel. */
export async function shareImageFile(
  file: File,
  text: string,
  title: string = SHARE_TITLE,
): Promise<ShareOutcome> {
  const nav = shareNavigator();
  let allowed = false;
  try {
    allowed = Boolean(
      nav &&
        typeof nav.share === 'function' &&
        typeof nav.canShare === 'function' &&
        nav.canShare.call(nav, { files: [file] }) === true,
    );
  } catch {
    allowed = false;
  }
  if (!allowed || !nav) return 'unsupported';

  try {
    await nav.share!.call(nav, { files: [file], title, text });
    return 'shared';
  } catch (error) {
    const name =
      error && typeof error === 'object' && 'name' in error
        ? String((error as { name?: unknown }).name ?? '')
        : '';
    return name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

function legacyCopy(text: string): boolean {
  try {
    if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.setAttribute('aria-hidden', 'true');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy') === true;
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Copy the live game link. Tries the async clipboard API, then a legacy fallback. */
export async function copyShareLink(text: string = SHARE_URL): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* Permission denied or insecure context: try the legacy path below. */
  }
  return legacyCopy(text);
}

/** Trigger a PNG download. Returns false when the browser refuses; caller shows a hint. */
export function downloadImage(dataUrl: string, filename: string): boolean {
  try {
    if (typeof document === 'undefined' || !dataUrl) return false;
    const anchor = document.createElement('a');
    let href = dataUrl;
    let objectUrl = '';
    try {
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        objectUrl = URL.createObjectURL(dataUrlToBlob(dataUrl));
        href = objectUrl;
      }
    } catch {
      href = dataUrl;
      objectUrl = '';
    }
    anchor.href = href;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    if (objectUrl) {
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          /* Already revoked or unsupported. */
        }
      }, 1500);
    }
    return true;
  } catch {
    return false;
  }
}
