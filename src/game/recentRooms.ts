/**
 * Pass F item 6: recent friend-room codes stored on this device only.
 * Key: nd.rec.rooms (JSON array of valid 4-character room codes, max 5, newest first).
 */

import { isValidRoomCode, ROOM_CODE_LENGTH } from '../../hosting/leaderboard-rules.js';

export const RECENT_ROOMS_KEY = 'nd.rec.rooms';
export const RECENT_ROOMS_MAX = 5;
export { ROOM_CODE_LENGTH };

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked. */
  }
  return null;
}

/** True only for one real 4-character room code (same alphabet as the server). */
export function isValidRecentRoomCode(raw: unknown): raw is string {
  return typeof raw === 'string' && isValidRoomCode(raw);
}

/** Keep only valid, unique codes, newest first, at most 5. Accepts an array or stored JSON. */
export function sanitizeRecentRooms(raw: unknown): string[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    if (!isValidRecentRoomCode(item)) continue;
    if (out.includes(item)) continue;
    out.push(item);
    if (out.length >= RECENT_ROOMS_MAX) break;
  }
  return out;
}

/** Add one valid code to the top; repeat codes move to the top; oldest drop past 5. */
export function addRecentRoom(current: readonly string[] | unknown, code: unknown): string[] {
  const rooms = sanitizeRecentRooms(current);
  if (!isValidRecentRoomCode(code)) return rooms;
  return [code, ...rooms.filter((item) => item !== code)].slice(0, RECENT_ROOMS_MAX);
}

export function readRecentRooms(storage: Storage | null = storageOrNull()): string[] {
  try {
    return sanitizeRecentRooms(storage?.getItem(RECENT_ROOMS_KEY) ?? null);
  } catch {
    return [];
  }
}

export function writeRecentRooms(rooms: readonly string[], storage: Storage | null = storageOrNull()): string[] {
  const clean = sanitizeRecentRooms(
    Array.isArray(rooms) ? Array.from(rooms) : [],
  );
  try {
    storage?.setItem(RECENT_ROOMS_KEY, JSON.stringify(clean));
  } catch {
    /* Storage blocked: the list stays in memory for this session only. */
  }
  return clean;
}

/** Save a code after a successful create or join. Invalid codes are rejected and never saved. */
export function rememberRecentRoom(code: unknown, storage: Storage | null = storageOrNull()): string[] {
  const current = readRecentRooms(storage);
  if (!isValidRecentRoomCode(code)) return current;
  const next = addRecentRoom(current, code);
  try {
    storage?.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
  } catch {
    /* Storage blocked. */
  }
  return next;
}
