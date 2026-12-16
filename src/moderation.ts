/**
 * Name moderation and privacy helpers.
 *
 * - Local block list in localStorage (`neonDodge.blockedNames`): blocked player
 *   names are hidden on the leaderboard and replaced in Quick Match.
 * - REPORT sends the reported nickname to the Worker `/api/report` endpoint.
 *   It never throws; a failed report is ignored quietly.
 */

import { apiUrl } from './config/api';

export const BLOCKED_NAMES_KEY = 'neonDodge.blockedNames';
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

/** Case-insensitive key used to compare player names for blocking. */
export function blockKey(name: string): string {
  return String(name).trim().toLowerCase();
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

export function blockName(name: string, storage: Storage | null = storageOrNull()): string[] {
  const key = blockKey(name);
  const current = readBlockedNames(storage);
  if (!key || current.includes(key)) return current;
  const next = [...current, key];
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

/** Send a name report. Never rejects. */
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
