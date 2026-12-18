/**
 * PASS H item 7: LOCAL ERROR LOG.
 *
 * One plain local key: nd.err.log (JSON array, default []). Keeps the last 20
 * errors with only { t, screen, msg }. msg is cleaned and limited to 120 chars;
 * room codes, player names, save keys/contents and long backup-style tokens are
 * redacted. Nothing is sent over the network and storage failures never throw.
 * The Settings Error log section is the only reader.
 */

import { STORAGE_KEYS } from './config';

export const ERROR_LOG_KEY = STORAGE_KEYS.errorLog;
export const ERROR_LOG_LIMIT = 20;
export const ERROR_LOG_MSG_MAX = 120;
export const ERROR_LOG_SCREEN_MAX = 32;
export const ERROR_LOG_EVENT = 'nd-error-log-changed';

export interface ErrorLogEntry {
  t: number;
  screen: string;
  msg: string;
}

export interface ErrorLogContext {
  screen?: string;
  privateTerms?: readonly string[];
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked (private mode). */
  }
  return null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Safe internal screen name: short, plain text, no separators or control chars. */
export function sanitizeErrorScreen(raw: unknown): string {
  const text = typeof raw === 'string' ? raw : '';
  const clean = text
    .replace(/[\u0000-\u001f\u007f|]+/g, ' ')
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ERROR_LOG_SCREEN_MAX);
  return clean || 'app';
}

/** Short, private message: no newlines, labels, names, keys, room codes or save blobs. */
export function sanitizeErrorMessage(raw: unknown, privateTerms: readonly string[] = []): string {
  let text = '';
  if (typeof raw === 'string') text = raw;
  else if (raw instanceof Error) text = raw.message || raw.name || '';
  else if (raw && typeof raw === 'object') {
    const rec = raw as { message?: unknown; msg?: unknown };
    if (typeof rec.message === 'string') text = rec.message;
    else if (typeof rec.msg === 'string') text = rec.msg;
  } else if (typeof raw === 'number' || typeof raw === 'boolean') text = String(raw);
  if (!text) text = 'Error';

  // One short line, no line breaks or control characters. Keep the copy separator safe.
  text = text.split(/\r?\n/)[0] ?? '';
  text = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\|/g, '/');

  // Remove exact private values from the live screen (player names, room codes, duel codes).
  const terms = privateTerms
    .map((term) => (typeof term === 'string' ? term.trim() : ''))
    .filter((term) => term.length > 0)
    .sort((a, b) => b.length - a.length);
  for (const term of terms) {
    const pattern = new RegExp(escapeRegExp(term), 'gi');
    text = text.replace(pattern, '[redacted]');
  }

  // JSON-like save contents: redact objects/arrays before removing braces.
  text = text.replace(/\{[^{}]*\}/g, ' [redacted] ').replace(/\[[^\[\]]*\]/g, ' [redacted] ');
  text = text.replace(/\{[^{}]*\}/g, ' [redacted] ').replace(/\[[^\[\]]*\]/g, ' [redacted] ');
  text = text.replace(/[{}[\]]/g, ' ');

  // Storage keys and known save/backup-style long tokens.
  text = text.replace(/\b(?:neonDodge|nd)\.[A-Za-z0-9._-]+/gi, ' [redacted] ');
  text = text.replace(/\b(?=[A-Za-z0-9+/=_-]{20,}\b)(?=[A-Za-z0-9+/=_-]*[0-9A-Z+/=])[A-Za-z0-9+/=_-]+\b/g, ' [redacted] ');
  // Room codes and short ID tokens: uppercase letters mixed with digits.
  text = text.replace(/\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*[0-9])[A-Z0-9]{4,}\b/g, '[redacted]');

  // Labelled personal or save values (name, player, room, code, save, backup, username).
  const labelled =
    /\b(room(?:\s*code)?|roomcode|match\s*id|matchid|duel\s*code|code|player(?:\s*name)?|username|user\s*name|name|save(?:\s*data|\s*contents?)?|backup(?:\s*code)?)\b\s*(?:(?:[:=#-]|is)\s*)?(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;
  text = text.replace(labelled, '$1 [redacted]');

  text = text.replace(/\s+/g, ' ').trim();
  if (!text) text = 'Error';
  return text.slice(0, ERROR_LOG_MSG_MAX);
}

function sanitizeTime(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
}

/** Read stored JSON into clean entries; unknown/garbage entries are dropped, last 20 kept. */
export function normalizeErrorLog(raw: unknown): ErrorLogEntry[] {
  let list: unknown = raw;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: ErrorLogEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.msg !== 'string') continue;
    const msg = sanitizeErrorMessage(rec.msg).trim();
    if (!msg) continue;
    out.push({
      t: sanitizeTime(rec.t),
      screen: sanitizeErrorScreen(rec.screen),
      msg,
    });
  }
  return out.slice(-ERROR_LOG_LIMIT);
}

/** Read nd.err.log. Missing, blocked or bad JSON returns []. Never writes. */
export function readErrorLog(storage: Storage | null = storageOrNull()): ErrorLogEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(ERROR_LOG_KEY);
    if (!raw) return [];
    return normalizeErrorLog(raw);
  } catch {
    return [];
  }
}

/** Write the clean last-20 list. Returns false (no throw) when storage fails or is full. */
export function writeErrorLog(entries: readonly ErrorLogEntry[], storage: Storage | null = storageOrNull()): boolean {
  if (!storage) return false;
  const clean = normalizeErrorLog(Array.from(entries)).slice(-ERROR_LOG_LIMIT);
  try {
    storage.setItem(ERROR_LOG_KEY, JSON.stringify(clean));
    return true;
  } catch {
    // Storage full or blocked: skip the write and keep the old log safe.
    return false;
  }
}

function notifyChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent(ERROR_LOG_EVENT));
    }
  } catch {
    /* UI refresh is best effort only. */
  }
}

export interface RecordErrorOptions {
  storage?: Storage | null;
  now?: number;
  privateTerms?: readonly string[];
}

/** Append one error; drop the oldest past 20. Storage full/blocked: no write, no crash. */
export function recordError(
  screen: string,
  error: unknown,
  options: RecordErrorOptions = {},
): ErrorLogEntry[] {
  const storage = options.storage === undefined ? storageOrNull() : options.storage;
  if (!storage) return [];
  const existing = readErrorLog(storage);
  const t =
    typeof options.now === 'number' && Number.isFinite(options.now) && options.now >= 0
      ? Math.trunc(options.now)
      : Date.now();
  const entry: ErrorLogEntry = {
    t,
    screen: sanitizeErrorScreen(screen),
    msg: sanitizeErrorMessage(error, options.privateTerms ?? []),
  };
  const next = [...existing, entry].slice(-ERROR_LOG_LIMIT);
  if (!writeErrorLog(next, storage)) return existing;
  notifyChanged();
  return next;
}

/** Clear after confirmation: writes [] (or removes the key if the write fails). */
export function clearErrorLog(storage: Storage | null = storageOrNull()): boolean {
  if (!storage) return false;
  let ok = false;
  try {
    storage.setItem(ERROR_LOG_KEY, '[]');
    ok = true;
  } catch {
    ok = false;
  }
  if (!ok) {
    try {
      storage.removeItem(ERROR_LOG_KEY);
      ok = true;
    } catch {
      ok = false;
    }
  }
  if (ok) notifyChanged();
  return ok;
}

/** Plain-text time for a bug report. */
export function formatErrorLogTime(t: number): string {
  if (!Number.isFinite(t) || t <= 0) return String(t);
  try {
    const d = new Date(t);
    if (Number.isNaN(d.getTime())) return String(t);
    return d.toISOString();
  } catch {
    return String(t);
  }
}

/** Copy plain text: one `time | screen | message` line per entry, oldest first. */
export function formatErrorLog(entries: readonly ErrorLogEntry[]): string {
  return normalizeErrorLog(Array.from(entries))
    .map((entry) => `${formatErrorLogTime(entry.t)} | ${entry.screen} | ${entry.msg}`)
    .join('\n');
}

export interface InstallErrorLogOptions {
  resolveContext?: () => ErrorLogContext | string | null | undefined;
  storage?: Storage | null;
  now?: () => number;
  target?: Window | null;
  consoleTarget?: Console | null;
}

function contextFrom(options: InstallErrorLogOptions): ErrorLogContext {
  try {
    const raw = options.resolveContext?.();
    if (typeof raw === 'string') return { screen: raw };
    if (raw && typeof raw === 'object') return raw;
  } catch {
    /* A broken context resolver must never block the app. */
  }
  return { screen: 'app' };
}

function messageFromReason(reason: unknown): unknown {
  if (reason instanceof Error) return reason.message || reason.name || 'Error';
  if (typeof reason === 'string') return reason;
  if (reason && typeof reason === 'object') {
    const rec = reason as { message?: unknown };
    if (typeof rec.message === 'string') return rec.message;
  }
  return 'Unhandled rejection';
}

/**
 * Install local listeners for window errors, promise rejections and console.error.
 * Listeners only write the local log; they never throw, send, pause or change screens.
 */
export function installErrorLogCapture(options: InstallErrorLogOptions = {}): () => void {
  const target = options.target === undefined ? (typeof window !== 'undefined' ? window : null) : options.target;
  const consoleTarget = options.consoleTarget === undefined ? (typeof console !== 'undefined' ? console : null) : options.consoleTarget;
  if (!target) return () => undefined;

  let busy = false;
  const log = (screenFallback: string, message: unknown): void => {
    if (busy) return;
    busy = true;
    try {
      const ctx = contextFrom(options);
      const screen = ctx.screen || screenFallback;
      recordError(screen, message, {
        storage: options.storage,
        now: options.now ? options.now() : undefined,
        privateTerms: ctx.privateTerms ?? [],
      });
    } catch {
      /* Logging must never break the app, even when storage is full. */
    } finally {
      busy = false;
    }
  };

  const onError = (event: ErrorEvent): void => {
    const incoming = event as ErrorEvent & { error?: unknown; message?: unknown };
    const raw = incoming.error instanceof Error ? incoming.error : incoming.error ?? incoming.message;
    log('app', raw instanceof Error ? raw.message || raw.name : raw);
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    log('app', messageFromReason((event as PromiseRejectionEvent & { reason?: unknown }).reason));
  };
  target.addEventListener('error', onError as EventListener);
  target.addEventListener('unhandledrejection', onRejection as EventListener);

  let originalConsoleError: ((...args: unknown[]) => void) | null = null;
  if (consoleTarget && typeof consoleTarget.error === 'function') {
    originalConsoleError = consoleTarget.error.bind(consoleTarget) as (...args: unknown[]) => void;
    const wrapped = (...args: unknown[]): void => {
      try {
        const first = args[0];
        const msg =
          first instanceof Error
            ? first.message || first.name
            : typeof first === 'string'
              ? args.length > 1
                ? args.map((part) => (typeof part === 'string' ? part : part instanceof Error ? part.message : '')).join(' ')
                : first
              : 'Console error';
        log('app', msg);
      } catch {
        /* Never break console.error. */
      }
      try {
        originalConsoleError?.(...args);
      } catch {
        /* Ignore console failures. */
      }
    };
    consoleTarget.error = wrapped as (...data: unknown[]) => void;
  }

  return () => {
    target.removeEventListener('error', onError as EventListener);
    target.removeEventListener('unhandledrejection', onRejection as EventListener);
    if (consoleTarget && originalConsoleError) consoleTarget.error = originalConsoleError as (...data: unknown[]) => void;
  };
}
