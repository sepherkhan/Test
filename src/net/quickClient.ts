/**
 * QUICK MATCH network client: JSON calls to /api/quick/*, a median server-clock
 * offset (estNow) and a poll scheduler with cadence and error backoff.
 *
 * Identity: random 32-hex playerId in localStorage plus the saved username.
 * No accounts and no cookies.
 */

import { resolveApiBase } from '../config/api';

export const QUICK_PLAYER_KEY = 'neonDodge.playerId';
export const QUICK_POLL_SEARCH_MS = 750;
export const QUICK_POLL_MATCH_MS = 500;
export const QUICK_POLL_MAX_BACKOFF_MS = 5_000;
export const QUICK_REQUEST_TIMEOUT_MS = 10_000;

export interface QuickPlayerJson {
  side: 'a' | 'b';
  name: string;
  score: number;
  tMs: number;
  final: number;
  finished: number;
  ready: boolean;
  rematch: boolean;
}

export interface QuickMatchJson {
  matchId: string;
  seed: number;
  target: number;
  status: 'ready' | 'racing' | 'finished' | 'abandoned';
  startAt: number | null;
  endsAt: number | null;
  deadlineAt: number | null;
  you: QuickPlayerJson;
  opponent: QuickPlayerJson;
  winner: 'a' | 'b' | 'draw' | null;
  reason: string | null;
  rematchClosed: boolean;
  /** Server result finalize time, when present. */
  finishedAt?: number | null;
  /** Duel room match: server-owned start, no ready flags and no countdown. */
  room?: boolean;
  noCountdown?: boolean;
  roomCode?: string;
  /** Friend-room round number (1 for the first round; 2+ for rematches). */
  roundNo?: number;
  /** Friend-room rematch rounds show a live countdown from startAt. */
  rematchCountdown?: boolean;
  roomOwnerSide?: 'a';
  powerUps?: Array<{
    index: number;
    at: number;
    offsetMs: number;
    kind?: 'shield' | 'blink' | 'slow' | 'surge';
    color?: string;
    durationMs?: number;
    cooldownMs?: number;
  }> | null;
  /** Friend-room computer match: fixed tier picked before start. */
  roomBot?: boolean;
  botTier?: 'none' | 'easy' | 'normal' | null;
}

export interface QuickResponse {
  ok: true;
  match: QuickMatchJson | null;
  searching?: boolean;
  requeued?: boolean;
  reason?: string | null;
  cancelled?: boolean;
  left?: boolean;
  serverTime: number;
}

export class QuickApiError extends Error {
  status: number;
  code: string;
  data: Record<string, unknown> | null;

  constructor(code: string, status: number, data: Record<string, unknown> | null = null) {
    super(code);
    this.name = 'QuickApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

const PLAYER_ID_RE = /^[0-9a-f]{32}$/;
let fallbackPlayerId = '';
let fallbackEntropyCounter = 0;

/**
 * Safe fallback when crypto.getRandomValues is missing: mix wall clock,
 * performance time and a counter through xorshift. Never uses Math.random.
 */
function fillFallbackBytes(bytes: Uint8Array): void {
  const perf =
    typeof globalThis.performance !== 'undefined' && typeof globalThis.performance.now === 'function'
      ? globalThis.performance.now()
      : 0;
  fallbackEntropyCounter = (fallbackEntropyCounter + 1) >>> 0;
  let state =
    (Date.now() ^ Math.floor(perf * 1_000_000) ^ Math.imul(fallbackEntropyCounter, 0x9e3779b1)) >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  for (let i = 0; i < bytes.length; i++) {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    bytes[i] = state & 0xff;
  }
}

export function randomPlayerId(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    fillFallbackBytes(bytes);
  }
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked (private mode). */
  }
  return null;
}

/** Read or create the persistent random 32-hex player id. */
export function getQuickPlayerId(storage: Storage | null = storageOrNull()): string {
  try {
    const stored = storage ? storage.getItem(QUICK_PLAYER_KEY) : null;
    if (stored && PLAYER_ID_RE.test(stored)) return stored;
    const next = /^[0-9a-f]{32}$/.test(fallbackPlayerId) ? fallbackPlayerId : randomPlayerId();
    fallbackPlayerId = next;
    if (storage) storage.setItem(QUICK_PLAYER_KEY, next);
    return next;
  } catch {
    if (!PLAYER_ID_RE.test(fallbackPlayerId)) fallbackPlayerId = randomPlayerId();
    return fallbackPlayerId;
  }
}

/** Median of recent serverTime - local midpoint samples. */
export class QuickClock {
  private readonly samples: number[] = [];
  private readonly maxSamples: number;
  private readonly nowFn: () => number;

  constructor(maxSamples = 5, nowFn: () => number = () => Date.now()) {
    this.maxSamples = Math.max(1, maxSamples);
    this.nowFn = nowFn;
  }

  note(serverTime: number, sentAt: number, receivedAt: number): void {
    if (!Number.isFinite(serverTime) || !Number.isFinite(sentAt) || !Number.isFinite(receivedAt)) return;
    this.samples.push(serverTime - (sentAt + receivedAt) / 2);
    if (this.samples.length > this.maxSamples) this.samples.shift();
  }

  get offsetMs(): number {
    if (this.samples.length === 0) return 0;
    const sorted = this.samples.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) return sorted[mid];
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  localNow(): number {
    return this.nowFn();
  }

  estNow(): number {
    return this.nowFn() + this.offsetMs;
  }

  // DEV_TOOLS_START
  debugInfo(): { samples: number; offsetMs: number } {
    return { samples: this.samples.length, offsetMs: this.offsetMs };
  }
  // DEV_TOOLS_END

}

export interface QuickClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  storage?: Storage | null;
  now?: () => number;
  timeoutMs?: number;
}

export class QuickClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch | null;
  private readonly storage: Storage | null;
  private readonly timeoutMs: number;
  readonly clock: QuickClock;
  private playerIdValue = '';
  readonly playerId: string;

  constructor(options: QuickClientOptions = {}) {
    this.baseUrl = resolveApiBase(options.baseUrl);
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    this.storage = options.storage === undefined ? storageOrNull() : options.storage;
    this.timeoutMs = options.timeoutMs ?? QUICK_REQUEST_TIMEOUT_MS;
    this.clock = new QuickClock(5, options.now ?? (() => Date.now()));
    this.playerIdValue = getQuickPlayerId(this.storage);
    this.playerId = this.playerIdValue;
  }

  private async request<T extends QuickResponse>(
    path: string,
    init: { method: 'GET' | 'POST'; body?: Record<string, unknown> },
  ): Promise<T> {
    if (!this.fetchImpl || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      throw new QuickApiError('offline', 0);
    }
    const sentAt = this.clock.localNow();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller !== null
        ? globalThis.setTimeout(() => controller.abort(), this.timeoutMs)
        : null;
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: init.method,
        cache: 'no-store',
        headers: init.body ? { 'content-type': 'application/json' } : undefined,
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: controller?.signal,
      });
    } catch (err) {
      if (timer !== null) globalThis.clearTimeout(timer);
      throw new QuickApiError('network', 0, { cause: String(err) });
    }
    if (timer !== null) globalThis.clearTimeout(timer);
    const receivedAt = this.clock.localNow();
    let data: Record<string, unknown> | null = null;
    let text = '';
    try {
      text = await response.text();
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      data = null;
    }
    if (data && typeof data.serverTime === 'number') {
      this.clock.note(data.serverTime, sentAt, receivedAt);
    }
    if (!response.ok || !data || data.ok !== true) {
      const code = typeof data?.error === 'string' ? data.error : `http_${response.status}`;
      throw new QuickApiError(code, response.status, data);
    }
    return data as unknown as T;
  }

  join(name: string): Promise<QuickResponse> {
    return this.request('/api/quick/join', {
      method: 'POST',
      body: { playerId: this.playerId, name },
    });
  }

  poll(matchId: string | null = null): Promise<QuickResponse> {
    const query = [`playerId=${encodeURIComponent(this.playerId)}`];
    if (matchId) query.push(`matchId=${encodeURIComponent(matchId)}`);
    return this.request(`/api/quick/poll?${query.join('&')}`, { method: 'GET' });
  }

  cancel(): Promise<QuickResponse> {
    return this.request('/api/quick/cancel', {
      method: 'POST',
      body: { playerId: this.playerId },
    });
  }

  ready(matchId: string): Promise<QuickResponse> {
    return this.request('/api/quick/ready', {
      method: 'POST',
      body: { playerId: this.playerId, matchId },
    });
  }

  /** Owner start: the server sets the start time; no ready flags or countdown. */
  startMatch(matchId: string): Promise<QuickResponse> {
    return this.request('/api/quick/start', {
      method: 'POST',
      body: { playerId: this.playerId, matchId },
    });
  }

  progress(matchId: string, score: number, tMs: number): Promise<QuickResponse> {
    return this.request('/api/quick/progress', {
      method: 'POST',
      body: { playerId: this.playerId, matchId, score: Math.max(0, Math.floor(score)), tMs: Math.max(0, Math.floor(tMs)) },
    });
  }

  result(matchId: string, score: number, tMs: number): Promise<QuickResponse> {
    return this.request('/api/quick/result', {
      method: 'POST',
      body: { playerId: this.playerId, matchId, score: Math.max(0, Math.floor(score)), tMs: Math.max(0, Math.floor(tMs)) },
    });
  }

  /** Friend-room computer final result: owner reports the frozen real bot run; server validates and stores side B. */
  botResult(matchId: string, score: number, tMs: number): Promise<QuickResponse> {
    return this.request('/api/quick/bot-result', {
      method: 'POST',
      body: { playerId: this.playerId, matchId, score: Math.max(0, Math.floor(score)), tMs: Math.max(0, Math.floor(tMs)) },
    });
  }

  rematch(matchId: string): Promise<QuickResponse> {
    return this.request('/api/quick/rematch', {
      method: 'POST',
      body: { playerId: this.playerId, matchId },
    });
  }

  leave(matchId: string | null = null): Promise<QuickResponse> {
    return this.request('/api/quick/leave', {
      method: 'POST',
      body: matchId ? { playerId: this.playerId, matchId } : { playerId: this.playerId },
    });
  }

  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    return {
      playerId: this.playerIdValue,
      baseUrl: this.baseUrl,
      clock: this.clock.debugInfo(),
    };
  }
  // DEV_TOOLS_END

}

export type QuickPollMode = 'off' | 'searching' | 'match';

export interface QuickPollerOptions {
  client: QuickClient;
  onResult: (res: QuickResponse) => void;
  onError?: (err: unknown, attempt: number) => void;
  baseSearchMs?: number;
  baseMatchMs?: number;
  maxBackoffMs?: number;
}

/**
 * Single-flight poller: never overlaps requests, uses 750 ms while searching
 * and 500 ms in a match, and backs off on errors up to 5 s.
 */
export class QuickPoller {
  private readonly client: QuickClient;
  private readonly onResult: (res: QuickResponse) => void;
  private readonly onError: ((err: unknown, attempt: number) => void) | undefined;
  private readonly baseSearchMs: number;
  private readonly baseMatchMs: number;
  private readonly maxBackoffMs: number;

  private mode: QuickPollMode = 'off';
  private matchId: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  private errors = 0;
  private generation = 0;
  private stopped = true;

  constructor(options: QuickPollerOptions) {
    this.client = options.client;
    this.onResult = options.onResult;
    this.onError = options.onError;
    this.baseSearchMs = options.baseSearchMs ?? QUICK_POLL_SEARCH_MS;
    this.baseMatchMs = options.baseMatchMs ?? QUICK_POLL_MATCH_MS;
    this.maxBackoffMs = options.maxBackoffMs ?? QUICK_POLL_MAX_BACKOFF_MS;
  }

  baseIntervalMs(): number {
    if (this.mode === 'match') return this.baseMatchMs;
    if (this.mode === 'searching') return this.baseSearchMs;
    return 0;
  }

  currentIntervalMs(): number {
    const base = this.baseIntervalMs();
    if (base <= 0) return 0;
    if (this.errors <= 0) return base;
    return Math.min(this.maxBackoffMs, base * 2 ** Math.min(this.errors, 4));
  }

  /** Set polling mode. Called on every transition; resets backoff. */
  configure(mode: QuickPollMode, matchId: string | null = null, immediate = false): void {
    this.generation++;
    this.mode = mode;
    this.matchId = mode === 'match' ? matchId : null;
    this.errors = 0;
    this.stopped = mode === 'off';
    if (this.timer !== null) {
      globalThis.clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.stopped && !this.inFlight) {
      this.schedule(immediate ? 0 : this.currentIntervalMs());
    }
  }

  stop(): void {
    this.configure('off');
  }

  private schedule(delay: number): void {
    if (this.stopped) return;
    if (this.timer !== null) globalThis.clearTimeout(this.timer);
    const gen = this.generation;
    this.timer = globalThis.setTimeout(() => {
      this.timer = null;
      if (gen !== this.generation) return;
      void this.tick();
    }, Math.max(0, delay));
  }

  private async tick(): Promise<void> {
    if (this.stopped || this.inFlight) return;
    const gen = this.generation;
    const pollMatchId = this.matchId;
    this.inFlight = true;
    try {
      const res = await this.client.poll(pollMatchId);
      if (gen === this.generation && !this.stopped) {
        this.errors = 0;
        this.onResult(res);
      }
    } catch (err) {
      if (gen === this.generation && !this.stopped) {
        this.errors++;
        this.onError?.(err, this.errors);
      }
    } finally {
      this.inFlight = false;
      if (!this.stopped && this.timer === null) {
        this.schedule(this.currentIntervalMs());
      }
    }
  }

  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    return {
      mode: this.mode,
      matchId: this.matchId,
      intervalMs: this.currentIntervalMs(),
      errors: this.errors,
      inFlight: this.inFlight,
      scheduled: this.timer !== null,
    };
  }
  // DEV_TOOLS_END

}
