/**
 * Recent friend-room codes stored on this device only.
 * Key: nd.rec.rooms (JSON array of entries, max 5, newest first).
 * Each entry keeps its valid 4-character code and an optional opponent name
 * (default ""). Legacy string entries still load with an empty name.
 */

import { isValidRoomCode, ROOM_CODE_LENGTH } from '../../hosting/leaderboard-rules.js';

export const RECENT_ROOMS_KEY = 'nd.rec.rooms';
export const RECENT_ROOMS_MAX = 5;
export { ROOM_CODE_LENGTH };

export interface RecentRoomEntry {
  code: string;
  name: string;
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked. */
  }
  return null;
}

function cleanName(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

/** True only for one real 4-character room code (same alphabet as the server). */
export function isValidRecentRoomCode(raw: unknown): raw is string {
  return typeof raw === 'string' && isValidRoomCode(raw);
}

function parseEntry(item: unknown): RecentRoomEntry | null {
  if (isValidRecentRoomCode(item)) return { code: item, name: '' };
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const rec = item as Record<string, unknown>;
  const code = typeof rec.code === 'string' ? rec.code : '';
  if (!isValidRecentRoomCode(code)) return null;
  return { code, name: cleanName(rec.name) };
}

/** Keep only valid, unique entries, newest first, at most 5, each with a name (default ""). */
export function sanitizeRecentRoomEntries(raw: unknown): RecentRoomEntry[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: RecentRoomEntry[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const entry = parseEntry(item);
    if (!entry || seen.has(entry.code)) continue;
    seen.add(entry.code);
    out.push(entry);
    if (out.length >= RECENT_ROOMS_MAX) break;
  }
  return out;
}

/** Legacy code-only view of the sanitized recent list. */
export function sanitizeRecentRooms(raw: unknown): string[] {
  return sanitizeRecentRoomEntries(raw).map((entry) => entry.code);
}

/** Add one valid code to the top; repeat codes move to the top; oldest drop past 5. */
export function addRecentRoomEntry(
  current: readonly (string | RecentRoomEntry)[] | unknown,
  code: unknown,
  name: unknown = '',
): RecentRoomEntry[] {
  const rooms = sanitizeRecentRoomEntries(current);
  if (!isValidRecentRoomCode(code)) return rooms;
  const existing = rooms.find((item) => item.code === code);
  const nextName = cleanName(name) || existing?.name || '';
  return [{ code, name: nextName }, ...rooms.filter((item) => item.code !== code)].slice(0, RECENT_ROOMS_MAX);
}

/** Legacy code-only add helper. */
export function addRecentRoom(current: readonly string[] | unknown, code: unknown): string[] {
  return addRecentRoomEntry(current, code).map((entry) => entry.code);
}

export function readRecentRoomEntries(storage: Storage | null = storageOrNull()): RecentRoomEntry[] {
  try {
    return sanitizeRecentRoomEntries(storage?.getItem(RECENT_ROOMS_KEY) ?? null);
  } catch {
    return [];
  }
}

/** Legacy code-only read helper. */
export function readRecentRooms(storage: Storage | null = storageOrNull()): string[] {
  return readRecentRoomEntries(storage).map((entry) => entry.code);
}

export function writeRecentRoomEntries(
  rooms: readonly (string | RecentRoomEntry)[],
  storage: Storage | null = storageOrNull(),
): RecentRoomEntry[] {
  const clean = sanitizeRecentRoomEntries(Array.isArray(rooms) ? Array.from(rooms) : []);
  try {
    storage?.setItem(RECENT_ROOMS_KEY, JSON.stringify(clean));
  } catch {
    /* Storage blocked: the list stays in memory for this session only. */
  }
  return clean;
}

export function writeRecentRooms(rooms: readonly string[], storage: Storage | null = storageOrNull()): string[] {
  return writeRecentRoomEntries(rooms, storage).map((entry) => entry.code);
}

/** Save a code and optional past opponent name after a successful create or join. */
export function rememberRecentRoomEntry(
  code: unknown,
  name: unknown = '',
  storage: Storage | null = storageOrNull(),
): RecentRoomEntry[] {
  const current = readRecentRoomEntries(storage);
  if (!isValidRecentRoomCode(code)) return current;
  const next = addRecentRoomEntry(current, code, name);
  try {
    storage?.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
  } catch {
    /* Storage blocked. */
  }
  return next;
}

/**
 * Legacy remember helper (code only, or optional name as the second argument).
 * Returns the ordered code list.
 */
export function rememberRecentRoom(
  code: unknown,
  nameOrStorage: Storage | string | null = storageOrNull(),
  storageMaybe?: Storage | null,
): string[] {
  const hasName = typeof nameOrStorage === 'string';
  const name = hasName ? nameOrStorage : '';
  const storage = hasName ? (storageMaybe ?? storageOrNull()) : nameOrStorage;
  return rememberRecentRoomEntry(code, name, storage).map((entry) => entry.code);
}

/** Update the stored opponent name for an existing code without changing list order. */
export function setRecentRoomName(
  code: unknown,
  name: unknown,
  storage: Storage | null = storageOrNull(),
): RecentRoomEntry[] {
  const rooms = readRecentRoomEntries(storage);
  if (!isValidRecentRoomCode(code)) return rooms;
  const idx = rooms.findIndex((entry) => entry.code === code);
  if (idx < 0) return rooms;
  const nextName = cleanName(name);
  if (rooms[idx].name === nextName) return rooms;
  const next = rooms.map((entry, i) => (i === idx ? { ...entry, name: nextName } : entry));
  try {
    storage?.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
  } catch {
    /* Storage blocked. */
  }
  return next;
}

/** True when an existing room lookup response describes a still-useful room code. */
export function isRecentRoomLookupValid(res: unknown): boolean {
  if (!res || typeof res !== 'object') return false;
  const data = res as { room?: unknown; closed?: unknown; ended?: unknown };
  if (data.closed === true || data.ended === true) return false;
  if (!data.room || typeof data.room !== 'object') return false;
  const status = (data.room as { status?: unknown }).status;
  return status !== 'closed';
}
