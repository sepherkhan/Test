/**
 * 1v1 duel link code (no backend).
 *
 * 40 bits = 5 bytes = 7 base64url chars, no padding.
 * Byte layout: v (8 bits, version 1), seed low, seed high, target low, target high.
 * Target is survival time in centiseconds, 100..30000 (1.00 s .. 300.00 s).
 *
 * The link puts the code in the hash (#d/<code>), never the query string, so the
 * code stays out of server logs and survives in-app browsers.
 */

export const DUEL_CODE_VERSION = 1;
export const DUEL_SEED_MAX = 0xffff;
export const DUEL_TARGET_MIN = 100;
export const DUEL_TARGET_MAX = 30000;
export const DUEL_CODE_LENGTH = 7;
export const DUEL_HASH_PREFIX = '#d/';
export const DUEL_MAX_LINK_LENGTH = 64;

export const DUEL_BAD_CODE_MESSAGE = 'That code is not valid. Check the link.';
export const DUEL_BAD_VERSION_MESSAGE = 'This code is from another version of the game.';

export interface DuelCodePayload {
  v: number;
  seed: number;
  target: number;
}

export type DuelDecodeResult =
  | { ok: true; payload: DuelCodePayload }
  | { ok: false; reason: 'invalid' | 'version'; message: string };

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CHAR_INDEX: Record<string, number> = {};
for (let i = 0; i < ALPHABET.length; i++) CHAR_INDEX[ALPHABET[i]] = i;

/** Encode any 5 bytes with an explicit version byte. Used for version/reject tests. */
export function encodeDuelRaw(v: number, seed: number, target: number): string {
  const bytes = [
    v & 0xff,
    seed & 0xff,
    (seed >> 8) & 0xff,
    target & 0xff,
    (target >> 8) & 0xff,
  ];
  let out = '';
  for (let i = 0; i < DUEL_CODE_LENGTH; i++) {
    let value = 0;
    for (let j = 0; j < 6; j++) {
      const bitPos = i * 6 + j;
      const bit =
        bitPos < 40 ? (bytes[bitPos >> 3] >> (7 - (bitPos & 7))) & 1 : 0;
      value = (value << 1) | bit;
    }
    out += ALPHABET[value];
  }
  return out;
}

/** Encode a valid v1 payload. Throws RangeError for out-of-range values. */
export function encodeDuelCode(seed: number, target: number): string {
  if (!Number.isInteger(seed) || seed < 0 || seed > DUEL_SEED_MAX) {
    throw new RangeError('Duel seed out of range (0..65535).');
  }
  if (!Number.isInteger(target) || target < DUEL_TARGET_MIN || target > DUEL_TARGET_MAX) {
    throw new RangeError('Duel target out of range (100..30000 cs).');
  }
  return encodeDuelRaw(DUEL_CODE_VERSION, seed, target);
}

function decodeChars(code: string): Uint8Array | null {
  if (code.length !== DUEL_CODE_LENGTH) return null;
  const values: number[] = [];
  for (let i = 0; i < code.length; i++) {
    const value = CHAR_INDEX[code[i]];
    if (value === undefined) return null;
    values.push(value);
  }
  // 7 chars carry 42 bits; the last 2 bits are padding and must be zero.
  if ((values[6] & 0x03) !== 0) return null;
  const bytes = new Uint8Array(5);
  for (let pos = 0; pos < 40; pos++) {
    const value = values[Math.floor(pos / 6)];
    const bit = (value >> (5 - (pos % 6))) & 1;
    if (bit) bytes[pos >> 3] |= 1 << (7 - (pos & 7));
  }
  return bytes;
}

const INVALID: DuelDecodeResult = { ok: false, reason: 'invalid', message: DUEL_BAD_CODE_MESSAGE };

/** Accept a full link (with #d/<code>) or a bare code. */
export function decodeDuelCode(text: string): DuelDecodeResult {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) return INVALID;
  const hashAt = raw.indexOf(DUEL_HASH_PREFIX);
  const code = hashAt >= 0 ? raw.slice(hashAt + DUEL_HASH_PREFIX.length) : raw;
  const bytes = decodeChars(code);
  if (!bytes) return INVALID;
  const v = bytes[0];
  if (v !== DUEL_CODE_VERSION) {
    return { ok: false, reason: 'version', message: DUEL_BAD_VERSION_MESSAGE };
  }
  const seed = bytes[1] | (bytes[2] << 8);
  const target = bytes[3] | (bytes[4] << 8);
  if (target < DUEL_TARGET_MIN || target > DUEL_TARGET_MAX) return INVALID;
  return { ok: true, payload: { v, seed, target } };
}

/** Build a full link from an explicit origin + pathname. Falls back to the bare hash if too long. */
export function duelLinkFor(seed: number, target: number, origin: string, pathname: string): string {
  const code = encodeDuelCode(seed, target);
  const base = `${origin}${pathname || '/'}`;
  const full = `${base}${DUEL_HASH_PREFIX}${code}`;
  if (full.length <= DUEL_MAX_LINK_LENGTH) return full;
  return `${DUEL_HASH_PREFIX}${code}`;
}

/** Build a full link from the current page (location.origin + location.pathname). */
export function buildDuelLink(seed: number, target: number): string {
  if (typeof window === 'undefined') {
    return `${DUEL_HASH_PREFIX}${encodeDuelCode(seed, target)}`;
  }
  const loc = window.location;
  return duelLinkFor(seed, target, loc.origin, loc.pathname);
}

/** 4235 cs -> "42.35". Whole centiseconds are always shown with two decimals. */
export function duelSeconds(cs: number): string {
  const safe = Math.max(0, Math.min(DUEL_TARGET_MAX, Math.round(Number.isFinite(cs) ? cs : 0)));
  return (safe / 100).toFixed(2);
}
