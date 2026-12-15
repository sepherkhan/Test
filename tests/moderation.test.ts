import { beforeEach, describe, expect, it } from 'vitest';
import {
  BLOCKED_NAMES_KEY,
  blockKey,
  blockName,
  filterBlockedRows,
  isBlockedName,
  readBlockedNames,
  reportPlayer,
  unblockName,
} from '../src/moderation';

describe('local block list', () => {
  beforeEach(() => window.localStorage.clear());

  it('blocks, matches case-insensitively and persists', () => {
    expect(readBlockedNames()).toEqual([]);
    expect(isBlockedName('Rude_1')).toBe(false);
    expect(blockName(' Rude_1 ')).toEqual(['rude_1']);
    expect(blockKey('RUDE_1')).toBe('rude_1');
    expect(isBlockedName('rude_1')).toBe(true);
    expect(readBlockedNames()).toEqual(['rude_1']);
    expect(JSON.parse(window.localStorage.getItem(BLOCKED_NAMES_KEY) ?? '[]')).toEqual(['rude_1']);
    // Blocking twice does not duplicate.
    expect(blockName('RUDE_1')).toEqual(['rude_1']);
  });

  it('hides blocked players from leaderboard rows', () => {
    blockName('TROLL');
    const rows = [
      { username: 'ALICE', score: 100 },
      { username: 'troll', score: 90 },
      { username: 'BOB', score: 80 },
    ];
    expect(filterBlockedRows(rows).map((r) => r.username)).toEqual(['ALICE', 'BOB']);
  });

  it('unblocks a name', () => {
    blockName('ONE');
    blockName('TWO');
    expect(unblockName('one')).toEqual(['two']);
    expect(isBlockedName('ONE')).toBe(false);
    expect(isBlockedName('TWO')).toBe(true);
    expect(readBlockedNames()).toEqual(['two']);
  });

  it('survives corrupt or blocked storage', () => {
    window.localStorage.setItem(BLOCKED_NAMES_KEY, '{not json');
    expect(readBlockedNames()).toEqual([]);
    expect(blockName('X')).toEqual(['x']);
  });
});

describe('reportPlayer', () => {
  it('POSTs name, reason and source to /api/report', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as unknown as typeof fetch;
    const res = await reportPlayer(
      { name: ' RUDE ', reason: 'offensive', source: 'quick' },
      { fetchImpl },
    );
    expect(res).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/report');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      name: 'RUDE',
      reason: 'offensive',
      source: 'quick',
    });
  });

  it('uses the configured full API base URL when given', async () => {
    let url = '';
    const fetchImpl = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;
    await reportPlayer(
      { name: 'X', source: 'leaderboard', baseUrl: 'https://api.example/' },
      { fetchImpl },
    );
    expect(url).toBe('https://api.example/api/report');
  });

  it('returns a failure without throwing on HTTP errors, network errors or bad names', async () => {
    let calls = 0;
    const failFetch = (async () => {
      calls++;
      return new Response(JSON.stringify({ ok: false, error: 'rate_limited' }), { status: 429 });
    }) as unknown as typeof fetch;
    expect(await reportPlayer({ name: 'X' }, { fetchImpl: failFetch })).toEqual({
      ok: false,
      error: 'http_429',
    });

    const offlineFetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await reportPlayer({ name: 'X' }, { fetchImpl: offlineFetch })).toEqual({
      ok: false,
      error: 'network',
    });

    const before = calls;
    expect(await reportPlayer({ name: '   ' }, { fetchImpl: failFetch })).toEqual({
      ok: false,
      error: 'invalid_name',
    });
    expect(calls).toBe(before);
  });
});
