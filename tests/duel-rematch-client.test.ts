import { describe, expect, it } from 'vitest';
import { RoomApiError, RoomClient, roomErrorKey } from '../src/net/roomClient';
import { initialQuickState, routeQuickMatch } from '../src/ui/quickState';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  } as Storage;
}

function player(side: 'a' | 'b', overrides: Record<string, unknown> = {}) {
  return {
    side,
    name: side === 'a' ? 'ALICE' : 'BOB',
    score: 11,
    tMs: 1000,
    final: 1,
    finished: 1,
    ready: true,
    rematch: false,
    ...overrides,
  };
}

describe('RoomClient rematch', () => {
  it('POSTs /api/duel/rematch with roomCode and seatToken and returns the server round', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(
        JSON.stringify({ ok: true, roomCode: 'ABCD', roundNo: 2, startAt: 9000, serverTime: 6000 }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;
    const client = new RoomClient({
      baseUrl: 'https://example.test',
      fetchImpl,
      storage: memoryStorage(),
      now: () => 6000,
    });
    const out = await client.rematch('ABCD');
    expect(out).toEqual({ ok: true, roomCode: 'ABCD', roundNo: 2, startAt: 9000, serverTime: 6000 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://example.test/api/duel/rematch');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ roomCode: 'ABCD', seatToken: client.playerId });
    expect(client.playerId).toMatch(/^[0-9a-f]{32}$/);

    const seat = 'a'.repeat(32);
    await client.rematch('ABCD', seat);
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ roomCode: 'ABCD', seatToken: seat });
  });

  it('does not retry and maps rematch error codes', async () => {
    let count = 0;
    const fetchImpl = (async () => {
      count++;
      return new Response(JSON.stringify({ ok: false, error: 'WINDOW_CLOSED', serverTime: 7000 }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    const client = new RoomClient({
      baseUrl: 'https://example.test',
      fetchImpl,
      storage: memoryStorage(),
      now: () => 7000,
    });
    await expect(client.rematch('ABCD')).rejects.toMatchObject({ code: 'WINDOW_CLOSED', status: 409 });
    expect(count).toBe(1);
    const err = new RoomApiError('NOT_OWNER', 403);
    expect(roomErrorKey(err)).toBe('duel.ownerOnly');
    expect(roomErrorKey(new RoomApiError('WINDOW_CLOSED', 409))).toBe('duel.errEnded');
    expect(roomErrorKey(new RoomApiError('ROOM_CLOSED', 409))).toBe('duel.errEnded');
  });
});

describe('quick reducer friend-room rematch', () => {
  const oldMatch = {
    matchId: 'm_old',
    seed: 5,
    target: 0,
    status: 'finished',
    startAt: 1000,
    endsAt: 301000,
    deadlineAt: 305000,
    you: player('a', { score: 11 }),
    opponent: player('b', { score: 10 }),
    winner: 'a',
    reason: 'finished',
    rematchClosed: false,
    room: true,
    noCountdown: true,
    roomCode: 'ABCD',
    roundNo: 1,
    rematchCountdown: false,
  } as never;

  it('moves from the finished result to the new racing round even with submitted=true', () => {
    const state = {
      ...initialQuickState,
      view: 'result' as const,
      match: oldMatch,
      submitted: true,
      localScore: 11,
      localTMs: 1000,
      outcome: 'win' as const,
    };
    const nextMatch = {
      ...(oldMatch as Record<string, unknown>),
      matchId: 'm_new',
      parentId: 'm_old',
      status: 'racing',
      startAt: 6000,
      endsAt: 186000,
      deadlineAt: 201000,
      you: player('a', { score: 0, tMs: 0, final: 0, finished: 0 }),
      opponent: player('b', { score: 0, tMs: 0, final: 0, finished: 0 }),
      winner: null,
      reason: null,
      roundNo: 2,
      rematchCountdown: true,
    } as never;
    const next = routeQuickMatch(state, 5000, nextMatch);
    expect(next.view).toBe('racing');
    expect(next.match?.matchId).toBe('m_new');
    expect(next.match?.roundNo).toBe(2);
    expect(next.match?.rematchCountdown).toBe(true);
    expect(next.match?.room).toBe(true);
    expect(next.match?.roomCode).toBe('ABCD');
    expect(next.submitted).toBe(false);
  });

  it('keeps waiting_rival for the same match after local final submission', () => {
    const racingSame = { ...(oldMatch as Record<string, unknown>), status: 'racing' } as never;
    const state = {
      ...initialQuickState,
      view: 'racing' as const,
      match: racingSame,
      submitted: true,
    };
    const next = routeQuickMatch(state, 5000, racingSame);
    expect(next.view).toBe('waiting_rival');
  });
});
