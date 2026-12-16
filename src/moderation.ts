/**
 * Name moderation and privacy helpers.
 *
 * - Local block list in localStorage (`neonDodge.blockedNames`): folded names
 *   are hidden on the leaderboard and Quick Match. Max 200 entries, on device only.
 * - Reports are sent only when the player taps Report. One report per folded
 *   name per device per day; the payload is { name, mode, day } and no IP is
 *   stored by the leaderboard report table.
 */

import { apiUrl } from './config/api';
import { foldName, safeDisplayName } from '../hosting/leaderboard-rules.js';

export const BLOCKED_NAMES_KEY = 'neonDodge.blockedNames';
export const REPORT_LOG_KEY = 'neonDodge.nameReportLog';
export const MAX_BLOCKED_NAMES = 200;
export const REPORT_ENDPOINT = '/api/report';
export const REPORT_TIMEOUT_MS = 4_000;

export type ReportSource = 'leaderboard' | 'quick' | 'other';

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked. */
  }
  return null;
}

/** Folded key used to compare player names for blocking. */
export function blockKey(name: string): string {
  return foldName(String(name ?? '').trim());
}

export function readBlockedNames(storage: Storage | null = storageOrNull()): string[] {
  try {
    const raw = storage ? storage.getItem(BLOCKED_NAMES_KEY) : null;
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const key = blockKey(item);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
    return out;
  } catch {
    return [];
  }
}

export function isBlockedName(name: string, storage: Storage | null = storageOrNull()): boolean {
  const key = blockKey(name);
  if (!key) return false;
  return readBlockedNames(storage).includes(key);
}

/**
 * Add a folded name to the local block list (max 200). The player's own folded
 * name is never added when `ownName` is supplied.
 */
export function blockName(
  name: string,
  storage: Storage | null = storageOrNull(),
  ownName = '',
): string[] {
  const key = blockKey(name);
  const current = readBlockedNames(storage);
  if (!key) return current;
  if (ownName && key === blockKey(ownName)) return current;
  if (current.includes(key)) return current;
  const next = [...current, key].slice(-MAX_BLOCKED_NAMES);
  try {
    if (storage) storage.setItem(BLOCKED_NAMES_KEY, JSON.stringify(next));
  } catch {
    /* Storage blocked: keep the in-memory list for this call only. */
  }
  return next;
}

export function unblockName(name: string, storage: Storage | null = storageOrNull()): string[] {
  const key = blockKey(name);
  const next = readBlockedNames(storage).filter((item) => item !== key);
  try {
    if (storage) storage.setItem(BLOCKED_NAMES_KEY, JSON.stringify(next));
  } catch {
    /* Ignore. */
  }
  return next;
}

/** Hide rows whose player name is on the local block list. */
export function filterBlockedRows<T extends { username: string }>(
  rows: readonly T[],
  storage: Storage | null = storageOrNull(),
): T[] {
  const blocked = new Set(readBlockedNames(storage));
  if (blocked.size === 0) return rows.slice();
  return rows.filter((row) => !blocked.has(blockKey(row.username)));
}

export interface ReportInput {
  name: string;
  reason?: string;
  source?: ReportSource;
  baseUrl?: string;
}

export interface ReportDeps {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Legacy report helper. Never rejects. Kept for the older /api/report payload. */
export async function reportPlayer(
  input: ReportInput,
  deps: ReportDeps = {},
): Promise<{ ok: boolean; error?: string }> {
  const name = String(input.name ?? '').trim();
  if (!name) return { ok: false, error: 'invalid_name' };
  const fetchImpl = deps.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!fetchImpl) return { ok: false, error: 'offline' };
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller !== null
      ? globalThis.setTimeout(() => controller.abort(), deps.timeoutMs ?? REPORT_TIMEOUT_MS)
      : null;
  try {
    const res = await fetchImpl(apiUrl(REPORT_ENDPOINT, input.baseUrl), {
      method: 'POST',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name,
        reason: input.reason ?? '',
        source: input.source ?? 'other',
      }),
      signal: controller?.signal,
    });
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    return { ok: true };
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }
}

const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Day key (YYYY-MM-DD) in UTC+8, used for the one-report-per-day guard. */
export function reportDayKey(now = Date.now()): string {
  return new Date(now + UTC8_OFFSET_MS).toISOString().slice(0, 10);
}

function readReportLog(storage: Storage | null): Record<string, boolean> {
  try {
    const raw = storage ? storage.getItem(REPORT_LOG_KEY) : null;
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === true) out[key] = true;
    }
    return out;
  } catch {
    return {};
  }
}

function reportLogKey(day: string, name: string): string {
  return `${day}|${foldName(name.trim())}`;
}

export function hasReportedName(
  name: string,
  day = reportDayKey(),
  storage: Storage | null = storageOrNull(),
): boolean {
  return readReportLog(storage)[reportLogKey(day, name)] === true;
}

export interface LeaderboardReportInput {
  name: string;
  mode?: string;
  day?: string;
  baseUrl?: string;
}

export interface LeaderboardReportDeps {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  storage?: Storage | null;
  now?: number;
}

/**
 * Report one displayed name. Guarded on this device to one report per name
 * per day; an already-reported name returns ok without any network call.
 */
export async function reportLeaderboardName(
  input: LeaderboardReportInput,
  deps: LeaderboardReportDeps = {},
): Promise<{ ok: boolean; already?: boolean; error?: string }> {
  const rawName = safeDisplayName(input.name);
  if (!rawName) return { ok: false, error: 'invalid_name' };
  const day = input.day && /^\d{4}-\d{2}-\d{2}$/.test(input.day) ? input.day : reportDayKey(deps.now ?? Date.now());
  const mode = typeof input.mode === 'string' && /^[A-Za-z0-9_]{1,16}$/.test(input.mode.trim())
    ? input.mode.trim().toLowerCase()
    : 'infinite';
  const storage = deps.storage !== undefined ? deps.storage : storageOrNull();
  const log = readReportLog(storage);
  const key = reportLogKey(day, rawName);
  if (log[key]) return { ok: true, already: true };
  const fetchImpl = deps.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!fetchImpl) return { ok: false, error: 'offline' };
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller !== null
      ? globalThis.setTimeout(() => controller.abort(), deps.timeoutMs ?? REPORT_TIMEOUT_MS)
      : null;
  try {
    const res = await fetchImpl(apiUrl(REPORT_ENDPOINT, input.baseUrl), {
      method: 'POST',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: rawName, mode, day }),
      signal: controller?.signal,
    });
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    const next: Record<string, boolean> = {};
    for (const [entry, value] of Object.entries(log)) {
      if (entry.startsWith(`${day}|`) && value === true) next[entry] = true;
    }
    next[key] = true;
    try {
      if (storage) storage.setItem(REPORT_LOG_KEY, JSON.stringify(next));
    } catch {
      /* Ignore storage failures; server still has the report. */
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }
}

/** Short alias for the leaderboard report call. */
export const reportName = reportLeaderboardName;
