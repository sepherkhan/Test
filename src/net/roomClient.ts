/**
 * DUEL ROOM network client: JSON calls to /api/rooms/*.
 * Server owns the 4-character code, seats, bot seat and start time.
 * Every request has a 5 s timeout; no request is retried automatically.
 */

import { resolveApiBase } from '../config/api';
import { QuickClock, getQuickPlayerId, type QuickMatchJson } from './quickClient';

export const ROOM_REQUEST_TIMEOUT_MS = 5_000;

export type RoomBotTier = 'none' | 'easy' | 'normal';

export interface RoomPowerUp {
  index: number;
  at: number;
  offsetMs: number;
}

export interface RoomJson {
  code: string;
  status: 'open' | 'racing' | 'closed';
  seed: number;
  roundNo?: number;
  seatToken?: string | null;
  owner: { name: string; host: boolean; you: boolean; side: 'a' };
  guest: { name: string; host: boolean; you: boolean; side: 'b'; bot?: boolean } | null;
  hostName: string;
  guestName: string | null;
  opponent: { kind: 'player' | 'bot'; side: 'b'; name: string; bot: boolean } | null;
  you: { side: 'a' | 'b' | null; isOwner: boolean; isGuest: boolean; name: string; seatToken?: string | null };
  bot: boolean;
  botTier: RoomBotTier;
  botInfo: {
    available: boolean;
    ready: boolean;
    joined: boolean;
    afterMs: number;
    waitMs: number;
    tier?: RoomBotTier;
  };
  waitingMs: number;
  waitingSince: number;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  startAt: number | null;
  matchId: string | null;
  match: QuickMatchJson | null;
  powerUps: RoomPowerUp[] | null;
  powerupTimes: number[] | null;
  serverNow: number;
}

export interface RoomResponse {
  ok: true;
  room: RoomJson | null;
  closed?: boolean;
  ended?: boolean;
  left?: boolean;
  serverTime: number;
}

export interface DuelRematchResponse {
  ok: true;
  roomCode: string;
  roundNo: number;
  startAt: number;
  serverTime: number;
}

export interface DuelPowerResponse {
  ok: true;
  serverTime: number;
  duel?: import('./duelPowerState').DuelPowerStateJson;
  accepted?: boolean;
  used?: boolean;
  ended?: boolean;
  skipped?: number;
  slotIndex?: number;
  kind?: string;
  power?: string;
  color?: string;
  startsAt?: number;
  endsAt?: number;
}

export class RoomApiError extends Error {
  status: number;
  code: string;
  data: Record<string, unknown> | null;

  constructor(code: string, status: number, data: Record<string, unknown> | null = null) {
    super(code);
    this.name = 'RoomApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

export interface RoomClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  storage?: Storage | null;
  now?: () => number;
  timeoutMs?: number;
}

export class RoomClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch | null;
  private readonly timeoutMs: number;
  readonly clock: QuickClock;
  private readonly storage: Storage | null;
  readonly playerId: string;

  constructor(options: RoomClientOptions = {}) {
    this.baseUrl = resolveApiBase(options.baseUrl);
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    this.timeoutMs = options.timeoutMs ?? ROOM_REQUEST_TIMEOUT_MS;
    this.clock = new QuickClock(5, options.now ?? (() => Date.now()));
    this.storage = options.storage === undefined ? storageOrNull() : options.storage;
    this.playerId = getQuickPlayerId(this.storage);
  }

  private async request<T extends { ok?: boolean; serverTime: number }>(
    path: string,
    init: { method: 'GET' | 'POST'; body?: Record<string, unknown> },
  ): Promise<T> {
    if (!this.fetchImpl || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      throw new RoomApiError('offline', 0);
    }
    const sentAt = this.clock.localNow();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fetchImpl = this.fetchImpl;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    const work = (async () => {
      const response = await fetchImpl(`${this.baseUrl}${path}`, {
        method: init.method,
        cache: 'no-store',
        headers: init.body ? { 'content-type': 'application/json' } : undefined,
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: controller?.signal,
      });
      const text = await response.text();
      return { response, text };
    })();
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = globalThis.setTimeout(() => {
        try {
          controller?.abort();
        } catch {
          /* ignore */
        }
        reject(new RoomApiError('network', 0, { timeout: true }));
      }, this.timeoutMs);
    });
    let response: Response;
    let text = '';
    try {
      const out = await Promise.race([work, timeoutPromise]);
      response = out.response;
      text = out.text;
    } catch (err) {
      if (timer !== undefined) globalThis.clearTimeout(timer);
      if (err instanceof RoomApiError) throw err;
      throw new RoomApiError('network', 0, { cause: String(err) });
    }
    if (timer !== undefined) globalThis.clearTimeout(timer);
    const receivedAt = this.clock.localNow();
    let data: Record<string, unknown> | null = null;
    try {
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
      throw new RoomApiError(code, response.status, data);
    }
    if (data.room && typeof data.room === 'object') {
      const room = data.room as RoomJson;
      if (room.serverNow === undefined && typeof data.serverTime === 'number') {
        room.serverNow = data.serverTime;
      }
    }
    return data as unknown as T;
  }

  createRoom(name: string): Promise<RoomResponse> {
    return this.request('/api/rooms/create', {
      method: 'POST',
      body: { playerId: this.playerId, name },
    });
  }

  joinRoom(code: string, name: string): Promise<RoomResponse> {
    return this.request('/api/rooms/join', {
      method: 'POST',
      body: { playerId: this.playerId, code, name },
    });
  }

  pollRoom(code: string): Promise<RoomResponse> {
    const query = [`playerId=${encodeURIComponent(this.playerId)}`, `code=${encodeURIComponent(code)}`];
    return this.request(`/api/rooms/poll?${query.join('&')}`, { method: 'GET' });
  }

  addBot(code: string): Promise<RoomResponse> {
    return this.request('/api/rooms/bot', {
      method: 'POST',
      body: { playerId: this.playerId, code },
    });
  }

  /** Host picks the friend-room computer tier before start (none, easy or normal). */
  setBotTier(code: string, tier: RoomBotTier): Promise<RoomResponse> {
    return this.request('/api/rooms/tier', {
      method: 'POST',
      body: { playerId: this.playerId, code, tier },
    });
  }

  startRoom(code: string): Promise<RoomResponse> {
    return this.request('/api/rooms/start', {
      method: 'POST',
      body: { playerId: this.playerId, code },
    });
  }

  leaveRoom(code: string): Promise<RoomResponse> {
    return this.request('/api/rooms/leave', {
      method: 'POST',
      body: { playerId: this.playerId, code },
    });
  }

  /** Friend-room owner rematch: same 4-character room code, next round. */
  rematch(roomCode: string, seatToken: string = this.playerId): Promise<DuelRematchResponse> {
    return this.request('/api/duel/rematch', {
      method: 'POST',
      body: { roomCode, seatToken },
    });
  }

  duelPowerState(matchId: string): Promise<DuelPowerResponse> {
    const query = [`playerId=${encodeURIComponent(this.playerId)}`, `matchId=${encodeURIComponent(matchId)}`];
    return this.request(`/api/duel/power/state?${query.join('&')}`, { method: 'GET' });
  }

  useDuelPower(matchId: string, slotIndex?: number): Promise<DuelPowerResponse> {
    const body: Record<string, unknown> = { playerId: this.playerId, matchId };
    if (typeof slotIndex === 'number' && Number.isInteger(slotIndex) && slotIndex >= 0) body.slotIndex = slotIndex;
    return this.request('/api/duel/power/use', { method: 'POST', body });
  }

  skipDuelPowerHazard(matchId: string, slotIndex: number): Promise<DuelPowerResponse> {
    return this.request('/api/duel/power/skip', {
      method: 'POST',
      body: { playerId: this.playerId, matchId, slotIndex },
    });
  }

  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    return {
      playerId: this.playerId,
      baseUrl: this.baseUrl,
      clock: this.clock.debugInfo(),
    };
  }
  // DEV_TOOLS_END

}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked */
  }
  return null;
}

/** Map a room API error to the exact lobby string key. */
export function roomErrorKey(err: unknown): string {
  const code =
    err instanceof RoomApiError
      ? err.code
      : err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
        ? String((err as { code: string }).code)
        : 'network';
  if (code === 'code_short' || code === 'invalid_code' || code === 'short') return 'duel.errShort';
  if (code === 'not_found') return 'duel.errNotFound';
  if (code === 'full' || code === 'has_player') return 'duel.errFull';
  if (code === 'ended' || code === 'expired' || code === 'closed' || code === 'ROOM_CLOSED' || code === 'WINDOW_CLOSED') {
    return 'duel.errEnded';
  }
  if (code === 'NOT_OWNER') return 'duel.ownerOnly';
  return 'duel.errNet';
}
