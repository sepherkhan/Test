import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  RECENT_ROOMS_KEY,
  addRecentRoomEntry,
  isRecentRoomLookupValid,
  readRecentRoomEntries,
  readRecentRooms,
  rememberRecentRoomEntry,
  sanitizeRecentRoomEntries,
  setRecentRoomName,
} from '../src/game/recentRooms';
import { STRINGS, t } from '../src/game/strings';
import { DuelResultUI } from '../src/ui/duelResult';
import { duelResultFromMatch } from '../src/ui/duelResultState';
import { SAVE_VERSION } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const LOBBY_SOURCE = readFileSync(path.join(ROOT, 'src', 'ui', 'duelLobby.ts'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'game.ts'), 'utf8');

function player(side: string, name: string, score: number) {
  return { side: side as 'a' | 'b', name, score, tMs: 0, final: 1, finished: 1, ready: true, rematch: false };
}

function match(overrides: Record<string, unknown> = {}) {
  return {
    matchId: 'm-1',
    seed: 1,
    target: 0,
    status: 'finished' as const,
    startAt: 1000,
    endsAt: 301000,
    deadlineAt: 305000,
    you: player('a', 'ALICE', 220),
    opponent: player('b', 'BOB', 180),
    winner: 'a' as 'a' | 'b' | 'draw' | null,
    reason: 'finished',
    rematchClosed: false,
    ...overrides,
  };
}

const RESULT_MARKUP = `
<section id="screen-quick" class="screen screen--quick">
  <div id="duel-result" class="duel-result" hidden>
    <div id="duel-result-card" class="duel-result-card">
      <p id="duel-result-pending" class="duel-result__pending">Checking result...</p>
      <h2 id="duel-result-word" class="duel-result__word" hidden>WIN</h2>
      <div id="duel-result-rows" class="duel-result__rows" hidden>
        <div class="duel-result__head"><span id="duel-result-score-label">Score</span></div>
        <div class="duel-result__row"><span id="duel-result-name-you">You</span><span id="duel-result-score-you">0</span></div>
        <div class="duel-result__row"><span id="duel-result-name-opponent">Opponent</span><span id="duel-result-score-opponent">0</span></div>
      </div>
      <div id="duel-result-actions" class="duel-result__actions" hidden>
        <button id="btn-duel-result-rematch" class="duel-result__btn duel-result__btn--rematch" type="button" hidden>REMATCH</button>
        <button id="btn-duel-result-back" class="duel-result__btn duel-result__btn--back" type="button">Back</button>
        <p id="duel-result-rematch-status" class="duel-result__rematch-status" role="status" hidden></p>
      </div>
    </div>
  </div>
</section>`;

let active: DuelResultUI | null = null;
beforeEach(() => {
  document.body.innerHTML = RESULT_MARKUP;
  window.localStorage.clear();
});
afterEach(() => {
  active?.destroy();
  active = null;
  document.body.innerHTML = '';
});

describe('PASS H item 5: Friend rematch polish strings', () => {
  it('uses exact note, New room, Copy code and toast strings with safe lengths', () => {
    expect(STRINGS.en['rematch.closed']).toBe('Room ended');
    expect(STRINGS.zh['rematch.closed']).toBe('房间已结束');
    expect(STRINGS.en['duel.newRoom']).toBe('New room');
    expect(STRINGS.zh['duel.newRoom']).toBe('新建房间');
    expect(STRINGS.en['duel.copy']).toBe('Copy code');
    expect(STRINGS.zh['duel.copy']).toBe('复制房间代码');
    expect(STRINGS.en['duel.copied']).toBe('Code copied');
    expect(STRINGS.zh['duel.copied']).toBe('已复制房间代码');

    expect(STRINGS.en['rematch.closed'].length).toBeLessThanOrEqual(12);
    expect(STRINGS.zh['rematch.closed'].length).toBeLessThanOrEqual(6);
    expect(STRINGS.en['duel.newRoom'].length).toBeLessThanOrEqual(10);
    expect(STRINGS.zh['duel.newRoom'].length).toBeLessThanOrEqual(4);
    expect(t('rematch.closed', 'en')).toBe('Room ended');
    expect(t('rematch.closed', 'zh')).toBe('房间已结束');
    expect(t('duel.newRoom', 'en')).toBe('New room');
    expect(t('duel.newRoom', 'zh')).toBe('新建房间');
  });

  it('keeps save version 3 and DEV tools on; adds no new storage key', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(RECENT_ROOMS_KEY).toBe('nd.rec.rooms');
    expect(GAME_SOURCE).not.toMatch(/nd\.rec\.(?!rooms)/);
    rememberRecentRoomEntry('ABCD', 'BOB');
    expect(Object.keys(window.localStorage)).toEqual(['nd.rec.rooms']);
    expect(JSON.parse(window.localStorage.getItem('nd.rec.rooms')!)).toEqual([{ code: 'ABCD', name: 'BOB' }]);
  });
});

describe('PASS H item 5: recent rooms name and lookup data', () => {
  it('reads legacy string entries with name "" and object entries with optional name', () => {
    window.localStorage.setItem('nd.rec.rooms', JSON.stringify(['ABCD', { code: 'EFGH', name: 'BOB' }, { code: 'JKMN' }]));
    expect(readRecentRoomEntries()).toEqual([
      { code: 'ABCD', name: '' },
      { code: 'EFGH', name: 'BOB' },
      { code: 'JKMN', name: '' },
    ]);
    expect(readRecentRooms()).toEqual(['ABCD', 'EFGH', 'JKMN']);
    expect(
      sanitizeRecentRoomEntries([
        { code: 'ABCD', name: 42 },
        { code: 'ABCD', name: 'DUP' },
        { code: 'BAD', name: 'NO' },
        null,
        'WXYZ',
      ]),
    ).toEqual([
      { code: 'ABCD', name: '' },
      { code: 'WXYZ', name: '' },
    ]);
  });

  it('adds and updates the past opponent name without reordering or adding keys', () => {
    rememberRecentRoomEntry('ABCD', 'ALICE');
    rememberRecentRoomEntry('EFGH', 'BOB');
    expect(addRecentRoomEntry([{ code: 'ABCD', name: 'ALICE' }], 'ABCD', 'CAROL')).toEqual([
      { code: 'ABCD', name: 'CAROL' },
    ]);
    setRecentRoomName('ABCD', 'DAVE');
    expect(readRecentRoomEntries()).toEqual([
      { code: 'EFGH', name: 'BOB' },
      { code: 'ABCD', name: 'DAVE' },
    ]);
    expect(Object.keys(window.localStorage)).toEqual(['nd.rec.rooms']);
  });

  it('decides room validity from the existing lookup response only', () => {
    expect(isRecentRoomLookupValid({ ok: true, room: { code: 'ABCD', status: 'open' } })).toBe(true);
    expect(isRecentRoomLookupValid({ ok: true, room: { code: 'ABCD', status: 'racing' } })).toBe(true);
    expect(isRecentRoomLookupValid({ ok: true, room: null, closed: true, ended: true })).toBe(false);
    expect(isRecentRoomLookupValid({ ok: true, room: { code: 'ABCD', status: 'closed' } })).toBe(false);
    expect(isRecentRoomLookupValid({ ok: true, room: null })).toBe(false);
    expect(isRecentRoomLookupValid(null)).toBe(false);
  });

  it('uses existing GET pollRoom lookup and never auto-joins or creates', () => {
    expect(GAME_SOURCE).toContain('this.roomClient.pollRoom(code)');
    expect(GAME_SOURCE).toContain('isRecentRoomLookupValid(res)');
    expect(GAME_SOURCE).toContain('onLookupRecent');
    expect(GAME_SOURCE).toContain('onNewRoom');
    expect(GAME_SOURCE).not.toMatch(/data-recent-join/);
    expect(GAME_SOURCE).toContain("err.code === 'ROOM_CLOSED'");
    expect(LOBBY_SOURCE).not.toContain('data-recent-join');
    expect(LOBBY_SOURCE).not.toContain('joinRecentCode');
    expect(LOBBY_SOURCE).not.toContain('execCommand');
    // New room only opens the start view; the normal create handler stays tap-only.
    const newRoom = LOBBY_SOURCE.slice(
      LOBBY_SOURCE.indexOf('private startNewRoom('),
      LOBBY_SOURCE.indexOf('private resetRecentFallbacks('),
    );
    expect(newRoom).toContain('this.openNewRoom(clean)');
    expect(newRoom).not.toContain('handlers.onCreate');
    expect(newRoom).not.toContain('handlers.onJoin');
  });
});

describe('PASS H item 5: Duel result Room ended note', () => {
  it('owner room gone hides Rematch and shows the plain Room ended note', () => {
    const ui = new DuelResultUI({ onRematch: vi.fn(), onBack: vi.fn() });
    active = ui;
    const model = duelResultFromMatch(match({ room: true, roomCode: 'ABCD', rematchClosed: true }));
    if (model.status !== 'result') throw new Error('expected result');
    ui.showResult(model);
    const rematch = document.getElementById('btn-duel-result-rematch') as HTMLButtonElement;
    const status = document.getElementById('duel-result-rematch-status') as HTMLElement;
    expect(rematch.hidden).toBe(true);
    expect(rematch.disabled).toBe(true);
    expect(rematch.getAttribute('aria-disabled')).toBe('true');
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('Room ended');
    expect(status.dataset.state).toBe('closed');
  });

  it('guest room gone hides Rematch and shows the same calm note', () => {
    const ui = new DuelResultUI({ onRematch: vi.fn(), onBack: vi.fn() });
    active = ui;
    const model = duelResultFromMatch(
      match({
        room: true,
        roomCode: 'ABCD',
        rematchClosed: true,
        you: player('b', 'BOB', 180),
        opponent: player('a', 'ALICE', 220),
        winner: 'a',
      }),
    );
    if (model.status !== 'result') throw new Error('expected result');
    ui.showResult(model);
    const rematch = document.getElementById('btn-duel-result-rematch') as HTMLButtonElement;
    const status = document.getElementById('duel-result-rematch-status') as HTMLElement;
    expect(rematch.hidden).toBe(true);
    expect(rematch.disabled).toBe(true);
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('Room ended');
    expect(status.dataset.state).toBe('closed');
  });

  it('an active owner still gets a live Rematch button and no note', () => {
    const ui = new DuelResultUI({ onRematch: vi.fn(), onBack: vi.fn() });
    active = ui;
    const model = duelResultFromMatch(match({ room: true, roomCode: 'ABCD' }));
    if (model.status !== 'result') throw new Error('expected result');
    ui.showResult(model);
    const rematch = document.getElementById('btn-duel-result-rematch') as HTMLButtonElement;
    const status = document.getElementById('duel-result-rematch-status') as HTMLElement;
    expect(rematch.hidden).toBe(false);
    expect(rematch.disabled).toBe(false);
    expect(rematch.textContent).toBe('REMATCH');
    expect(status.hidden).toBe(true);
  });

  it('puts the note after the buttons in markup and under the action row in CSS, with 48 px buttons', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const actions = doc.getElementById('duel-result-actions')!;
    const back = doc.getElementById('btn-duel-result-back')!;
    const status = doc.getElementById('duel-result-rematch-status')!;
    expect(actions.contains(status)).toBe(true);
    expect(Array.from(actions.children).indexOf(status)).toBeGreaterThan(Array.from(actions.children).indexOf(back));
    const rule = CSS.match(/\.duel-result__rematch-status\s*\{([^}]*)\}/s);
    expect(rule).not.toBeNull();
    expect(rule![1]).toContain('order: 3;');
    expect(rule![1]).toContain('flex: 1 0 100%;');
    expect(rule![1]).not.toMatch(/animation\s*:/);
    expect(rule![1]).not.toMatch(/transition\s*:/);
    const btn = CSS.match(/\.duel-result__btn\s*\{[^}]*height:\s*48px/s);
    expect(btn).not.toBeNull();
  });

  it('lays out Recent rooms with one 48 px action button per row and invite text', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const invite = doc.getElementById('duel-lobby-invite')!;
    const inviteText = doc.getElementById('duel-invite-text') as HTMLTextAreaElement;
    const waitInvite = doc.getElementById('duel-wait-invite')!;
    const waitText = doc.getElementById('duel-wait-invite-text') as HTMLTextAreaElement;
    expect(invite.hasAttribute('hidden')).toBe(true);
    expect(waitInvite.hasAttribute('hidden')).toBe(true);
    expect(inviteText.readOnly).toBe(true);
    expect(waitText.readOnly).toBe(true);
    expect(inviteText.getAttribute('data-i18n')).toBeNull();
    expect(HTML.indexOf('id="btn-duel-create"')).toBeLessThan(HTML.indexOf('id="duel-lobby-invite"'));
    expect(CSS).toMatch(/\.duel-recent__action\s*\{[^}]*min-height:\s*48px[^}]*height:\s*48px/s);
    expect(CSS).toMatch(/\.duel-recent__fallback\s*\{[^}]*min-height:\s*48px/s);
    expect(CSS).toMatch(/\.duel-lobby__invite-text\s*\{[^}]*min-height:\s*48px/s);
    expect(LOBBY_SOURCE).toContain("btn.dataset.recentAction = 'copy'");
    expect(LOBBY_SOURCE).toContain("btn.dataset.recentAction = 'new'");
    expect(LOBBY_SOURCE).toContain("t('duel.copy', getLang())");
    expect(LOBBY_SOURCE).toContain("t('duel.newRoom', getLang())");
    expect(LOBBY_SOURCE).toContain("t('duel.copied', getLang())");
    expect(LOBBY_SOURCE).toContain("t('duel.inviteDraft', lang)");
    expect(LOBBY_SOURCE).toContain("t('duel.inviteWaiting', lang)");
    expect(LOBBY_SOURCE).toContain('showRecentFallback(code, row)');
  });
});
