/**
 * Pure DUEL LOBBY helpers. No DOM and no timers: code normalisation, the
 * 10 s tap-only bot gate, and the single-request locks are testable here.
 */

import {
  ROOM_BOT_WAIT_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCodeInput,
} from '../../hosting/leaderboard-rules.js';
import type { RoomBotTier, RoomJson } from '../net/roomClient';

export {
  ROOM_BOT_WAIT_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCodeInput,
};

/** True when the 4 box values are all valid room-code characters. */
export function lobbyJoinReady(code: string): boolean {
  return isValidRoomCode(code);
}

/** Friend-room tier label key. Unknown values fall back to normal. */
export function lobbyTierLabelKey(tier: RoomBotTier | null | undefined): string {
  if (tier === 'none') return 'duel.botNone';
  if (tier === 'easy') return 'duel.botEasy';
  return 'duel.botNormal';
}

/** Only the host can change the tier and only while the room is open (before start). */
export function lobbyTierEditable(room: RoomJson | null): boolean {
  return Boolean(room && room.status === 'open' && room.you.isOwner);
}

/** Show the computer-player button only after the 10 s wait, with no player in seat 2. */
export function lobbyBotButtonVisible(room: RoomJson | null, nowMs: number): boolean {
  if (!room || room.status !== 'open') return false;
  if (room.botTier === 'none') return false;
  if (room.guest || room.bot || room.opponent) return false;
  if (room.botInfo && room.botInfo.joined) return false;
  const waited = Number.isFinite(room.waitingMs) ? room.waitingMs : Math.max(0, nowMs - room.waitingSince);
  return waited >= ROOM_BOT_WAIT_MS;
}

/** Remaining wait in ms before the bot button can appear (0 when already due). */
export function lobbyBotWaitRemaining(room: RoomJson | null): number {
  if (!room || room.status !== 'open') return 0;
  if (room.botTier === 'none') return 0;
  if (room.guest || room.bot || room.opponent) return 0;
  const waited = Number.isFinite(room.waitingMs) ? room.waitingMs : 0;
  return Math.max(0, ROOM_BOT_WAIT_MS - waited);
}

/** One request at a time: a second tap is ignored until the reply or timeout clears the lock. */
export class LobbyRequestLock {
  private busy = false;
  private token = 0;

  get locked(): boolean {
    return this.busy;
  }

  /** Returns a token when acquired, or null when a request is already in flight. */
  acquire(): number | null {
    if (this.busy) return null;
    this.busy = true;
    this.token += 1;
    return this.token;
  }

  isCurrent(token: number): boolean {
    return this.busy && token === this.token;
  }

  release(token?: number): void {
    if (token !== undefined && token !== this.token) return;
    this.busy = false;
  }
}

/** Copy payload for the waiting room: exact uppercase 4-character code. */
export function lobbyCopyCode(room: Pick<RoomJson, 'code'> | null | undefined): string {
  if (!room || typeof room.code !== 'string') return '';
  return room.code.trim().toUpperCase();
}

/** Selectable room code cells (never saved to history). */
export function roomCodeCells(code: string): [string, string, string, string] {
  const clean = normalizeRoomCodeInput(code);
  const padded = `${clean}${''.padEnd(ROOM_CODE_LENGTH, ' ')}`.slice(0, ROOM_CODE_LENGTH);
  return [padded[0] ?? '', padded[1] ?? '', padded[2] ?? '', padded[3] ?? ''];
}
