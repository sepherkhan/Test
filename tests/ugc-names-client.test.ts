import { beforeEach, describe, expect, it } from 'vitest';
import {
  BLOCKED_NAMES_KEY,
  MAX_BLOCKED_NAMES,
  blockKey,
  blockName,
  hasReportedName,
  readBlockedNames,
  reportLeaderboardName,
  unblockName,
} from '../src/moderation';
import {
  UGC_STRINGS,
  consumeInvalidNamePrompt,
  isNameChangeUsed,
  markNameChangeWeek,
  NAME_CHANGE_WEEK_KEY,
  weekKeyUTC8,
} from '../src/ugcNames';

describe('folded local block list safeguards', () => {
  beforeEach(() => window.localStorage.clear());

  it('stores folded names and caps the list at 200 entries', () => {
    expect(blockKey('Rude_1')).toBe('rudei');
    blockName('Rude_1');
    expect(readBlockedNames()).toEqual(['rudei']);
    for (let i = 0; i < 240; i++) blockName(`Player${i}`);
    const list = readBlockedNames();
    expect(list).toHaveLength(MAX_BLOCKED_NAMES);
    expect(list.length).toBe(200);
    expect(list).toContain(blockKey('Player239'));
    expect(list).not.toContain('rudei');
    expect(JSON.parse(window.localStorage.getItem(BLOCKED_NAMES_KEY) ?? '[]')).toHaveLength(200);
  });

  it('never blocks the player own folded name', () => {
    expect(blockName('Mine_1', undefined, 'Mine_1')).toEqual([]);
    expect(blockName('other', undefined, 'Mine_1')).toEqual(['other']);
    expect(unblockName('OTHER')).toEqual([]);
  });

  it('treats leet and punctuation variants as the same folded name', () => {
    blockName('sh1t');
    expect(readBlockedNames()).toEqual(['shit']);
    expect(unblockName('s_h_i_t')).toEqual([]);
  });
});

describe('leaderboard name reports', () => {
  beforeEach(() => window.localStorage.clear());

  it('sends {name, mode, day} once per name per device per day', async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;
    const deps = { fetchImpl, storage: window.localStorage, now: Date.UTC(2026, 11, 16, 12) };
    const first = await reportLeaderboardName({ name: 'ACE', mode: 'quick' }, deps);
    expect(first).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/report');
    expect(calls[0].body).toEqual({ name: 'ACE', mode: 'quick', day: '2026-12-16' });
    expect(hasReportedName('ACE', '2026-12-16')).toBe(true);

    const second = await reportLeaderboardName({ name: 'ACE', mode: 'quick' }, deps);
    expect(second).toEqual({ ok: true, already: true });
    expect(calls).toHaveLength(1);

    const nextDay = await reportLeaderboardName(
      { name: 'ACE', mode: 'quick' },
      { ...deps, now: Date.UTC(2026, 11, 17, 12) },
    );
    expect(nextDay).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it('does not log a failed report', async () => {
    const fetchImpl = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
    const res = await reportLeaderboardName(
      { name: 'ACE', mode: 'infinite', day: '2026-12-16' },
      { fetchImpl, storage: window.localStorage },
    );
    expect(res).toEqual({ ok: false, error: 'http_500' });
    expect(hasReportedName('ACE', '2026-12-16')).toBe(false);
  });
});

describe('weekly UTC+8 rename limit and one-time invalid-name prompt', () => {
  beforeEach(() => window.localStorage.clear());

  it('uses Monday keys in UTC+8', () => {
    // Sunday 2026-12-20 16:30 UTC is Monday 2026-12-21 00:30 in UTC+8.
    expect(weekKeyUTC8(Date.UTC(2026, 11, 20, 15, 59))).toBe('2026-12-14');
    expect(weekKeyUTC8(Date.UTC(2026, 11, 20, 16, 0))).toBe('2026-12-21');
    expect(weekKeyUTC8(Date.UTC(2026, 11, 16, 12, 0))).toBe('2026-12-14');
  });

  it('marks one free change per week for valid saved names only', () => {
    const now = Date.UTC(2026, 11, 16, 12, 0);
    expect(isNameChangeUsed('Alice', now)).toBe(false);
    markNameChangeWeek(now);
    expect(window.localStorage.getItem(NAME_CHANGE_WEEK_KEY)).toBe('2026-12-14');
    expect(isNameChangeUsed('Bob', now)).toBe(true);
    expect(isNameChangeUsed('Alice', Date.UTC(2026, 11, 21, 1, 0))).toBe(false);
    // An invalid old name must still be replaceable (the player is asked to pick a new one).
    expect(isNameChangeUsed('fuck', now)).toBe(false);
  });

  it('asks once for a saved invalid name without deleting anything', () => {
    window.localStorage.setItem('neonDodge.username', 'Old-Name');
    expect(consumeInvalidNamePrompt('Old-Name')).toBe(true);
    expect(window.localStorage.getItem('neonDodge.username')).toBe('Old-Name');
    expect(consumeInvalidNamePrompt('Old-Name')).toBe(false);
    expect(consumeInvalidNamePrompt('Alice')).toBe(false);
    expect(consumeInvalidNamePrompt('')).toBe(false);
  });
});

describe('bilingual UGC strings match the brief', () => {
  it('keeps every EN/ZH string exact and non-empty', () => {
    expect(Object.keys(UGC_STRINGS)).toHaveLength(23);
    expect(UGC_STRINGS['name.title']).toMatchObject({ en: 'Change name', zh: '修改昵称' });
    expect(UGC_STRINGS['name.required']).toMatchObject({ en: 'Choose a new name.', zh: '请重新设置昵称。' });
    expect(UGC_STRINGS['board.report.confirm']).toMatchObject({
      en: 'Report this name? We will review it.',
      zh: '举报这个昵称？我们会进行审核。',
    });
    expect(UGC_STRINGS['board.report.sent']).toMatchObject({
      en: 'Thank you. Your report was sent, and we check every report.',
      zh: '谢谢。举报已发送，我们会查看每一份举报。',
      enMax: 59,
      zhMax: 20,
    });
    expect(UGC_STRINGS['board.blocked.empty']).toMatchObject({ en: 'No blocked names.', zh: '没有已屏蔽的昵称。' });
    for (const [key, entry] of Object.entries(UGC_STRINGS)) {
      expect(entry.en.length, `${key} EN non-empty`).toBeGreaterThan(0);
      expect(entry.zh.length, `${key} ZH non-empty`).toBeGreaterThan(0);
    }
  });
});
