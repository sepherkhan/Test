import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  RECENT_ROOMS_KEY,
  RECENT_ROOMS_MAX,
  addRecentRoom,
  isValidRecentRoomCode,
  readRecentRooms,
  rememberRecentRoom,
  sanitizeRecentRooms,
  writeRecentRooms,
} from '../src/game/recentRooms';
import { SAVE_VERSION } from '../src/game/save';
import { t } from '../src/game/strings';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'game.ts'), 'utf8');
const LOBBY_SOURCE = readFileSync(path.join(ROOT, 'src', 'ui', 'duelLobby.ts'), 'utf8');

describe('Pass F item 6: recent room codes storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('uses nd.rec.rooms and starts empty', () => {
    expect(RECENT_ROOMS_KEY).toBe('nd.rec.rooms');
    expect(RECENT_ROOMS_MAX).toBe(5);
    expect(readRecentRooms()).toEqual([]);
    expect(window.localStorage.getItem('nd.rec.rooms')).toBeNull();
  });

  it('accepts only real 4-character room codes and rejects wrong length or bad characters', () => {
    expect(isValidRecentRoomCode('ABCD')).toBe(true);
    expect(isValidRecentRoomCode('WXYZ')).toBe(true);
    expect(isValidRecentRoomCode('2345')).toBe(true);
    expect(isValidRecentRoomCode('ABC')).toBe(false);
    expect(isValidRecentRoomCode('ABCDE')).toBe(false);
    expect(isValidRecentRoomCode('AB0D')).toBe(false);
    expect(isValidRecentRoomCode('AB1D')).toBe(false);
    expect(isValidRecentRoomCode('AILD')).toBe(false);
    expect(isValidRecentRoomCode('AB!D')).toBe(false);
    expect(isValidRecentRoomCode('abcd')).toBe(false);
    expect(isValidRecentRoomCode('ABCD ')).toBe(false);
    expect(isValidRecentRoomCode('')).toBe(false);
    expect(isValidRecentRoomCode(null)).toBe(false);
    expect(isValidRecentRoomCode(1234)).toBe(false);
  });

  it('saves a valid code at the top and does not save invalid codes', () => {
    expect(rememberRecentRoom('ABCD')).toEqual(['ABCD']);
    expect(window.localStorage.getItem('nd.rec.rooms')).toBe(JSON.stringify([{ code: 'ABCD', name: '' }]));

    const before = window.localStorage.getItem('nd.rec.rooms');
    for (const bad of ['ABC', 'ABCDE', 'AB0D', 'A!CD', 'abcd', null, 42, '']) {
      expect(rememberRecentRoom(bad)).toEqual(['ABCD']);
      expect(window.localStorage.getItem('nd.rec.rooms')).toBe(before);
    }
    // Invalid codes never create the key on a fresh device.
    window.localStorage.clear();
    expect(rememberRecentRoom('BAD')).toEqual([]);
    expect(window.localStorage.getItem('nd.rec.rooms')).toBeNull();
  });

  it('drops the oldest code when full: 6 joins keep only 5, newest first', () => {
    const codes = ['ABCD', 'EFGH', 'JKMN', 'PQRS', 'TUVW', 'XY23'];
    let rooms: string[] = [];
    for (const code of codes) rooms = rememberRecentRoom(code);
    expect(rooms).toEqual(['XY23', 'TUVW', 'PQRS', 'JKMN', 'EFGH']);
    expect(rooms).toHaveLength(5);
    expect(rooms).not.toContain('ABCD');
    expect(new Set(rooms).size).toBe(5);
    expect(readRecentRooms()).toEqual(rooms);
    expect(JSON.parse(window.localStorage.getItem('nd.rec.rooms')!)).toEqual(rooms.map((code) => ({ code, name: '' })));
  });

  it('moves a repeated code to the top with no duplicate', () => {
    let rooms: string[] = [];
    for (const code of ['ABCD', 'EFGH', 'JKMN']) rooms = rememberRecentRoom(code);
    expect(rooms).toEqual(['JKMN', 'EFGH', 'ABCD']);
    rooms = rememberRecentRoom('ABCD');
    expect(rooms).toEqual(['ABCD', 'JKMN', 'EFGH']);
    expect(rooms).toHaveLength(3);
    expect(addRecentRoom(['ABCD', 'EFGH'], 'EFGH')).toEqual(['EFGH', 'ABCD']);
  });

  it('sanitizes stored data: invalid entries drop, duplicates drop, max 5 kept', () => {
    expect(sanitizeRecentRooms(null)).toEqual([]);
    expect(sanitizeRecentRooms('not json')).toEqual([]);
    expect(sanitizeRecentRooms({})).toEqual([]);
    expect(sanitizeRecentRooms(['ABCD', 'BAD', 'ABCD', 'EFGH', 'AB0D', 'JKMN', 'PQRS', 'TUVW', 'XY23'])).toEqual([
      'ABCD',
      'EFGH',
      'JKMN',
      'PQRS',
      'TUVW',
    ]);
    window.localStorage.setItem('nd.rec.rooms', JSON.stringify(['WXYZ', 'ABCD', 'ABCD', 'X']));
    expect(readRecentRooms()).toEqual(['WXYZ', 'ABCD']);
    window.localStorage.setItem('nd.rec.rooms', '{broken');
    expect(readRecentRooms()).toEqual([]);
    expect(writeRecentRooms(['ABCD', 'BAD', 'ABCD', 'EFGH'])).toEqual(['ABCD', 'EFGH']);
    expect(JSON.parse(window.localStorage.getItem('nd.rec.rooms')!)).toEqual([
      { code: 'ABCD', name: '' },
      { code: 'EFGH', name: '' },
    ]);
  });

  it('rejects invalid codes in addRecentRoom without changing existing valid codes', () => {
    expect(addRecentRoom(['ABCD', 'EFGH'], 'ABC')).toEqual(['ABCD', 'EFGH']);
    expect(addRecentRoom(['ABCD', 'EFGH'], 'AB0D')).toEqual(['ABCD', 'EFGH']);
    expect(addRecentRoom(['ABCD', 'EFGH'], 'IJKL')).toEqual(['ABCD', 'EFGH']);
  });
});

describe('Pass F item 6: recent rooms UI contract', () => {
  it('uses the exact EN and zh strings', () => {
    expect(t('duel.recentRooms', 'en')).toBe('Recent rooms');
    expect(t('duel.recentRooms', 'zh')).toBe('最近房间');
    expect(t('duel.recentCopied', 'en')).toBe('Code copied');
    expect(t('duel.recentCopied', 'zh')).toBe('已复制房间代码');
  });

  it('puts Recent rooms below the room code field and above the join action, hidden by default', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const start = doc.getElementById('duel-lobby-start')!;
    const boxes = doc.getElementById('duel-code-boxes')!;
    const recent = doc.getElementById('duel-recent-rooms')!;
    const join = doc.getElementById('btn-duel-join')!;
    expect(recent).not.toBeNull();
    expect(start.contains(recent)).toBe(true);
    expect(recent.hasAttribute('hidden')).toBe(true);
    expect(recent.querySelector('#duel-recent-title')?.textContent?.trim()).toBe('Recent rooms');
    expect(recent.querySelector('#duel-recent-title')?.getAttribute('data-i18n')).toBe('duel.recentRooms');
    expect(recent.querySelector('#duel-recent-list')?.getAttribute('role')).toBe('list');
    expect(recent.querySelector('#duel-recent-copied')?.getAttribute('role')).toBe('status');
    const order = (el: Element) => Array.from(start.querySelectorAll('*')).indexOf(el);
    expect(order(recent)).toBeGreaterThan(order(boxes));
    expect(order(recent)).toBeLessThan(order(join));
    expect(HTML.indexOf('id="duel-recent-rooms"')).toBeLessThan(HTML.indexOf('id="btn-duel-join"'));
  });

  it('styles the header and rows at 48 px with one 48 px action button per row and an 8 px gap', () => {
    const title = CSS.match(/\.duel-recent__title\s*\{[^}]*height:\s*48px/s);
    expect(title).not.toBeNull();
    const row = CSS.match(/\.duel-recent__row\s*\{[^}]*gap:\s*8px[^}]*height:\s*48px/s);
    expect(row).not.toBeNull();
    expect(CSS).toMatch(/\.duel-recent__action\s*\{[^}]*min-height:\s*48px[^}]*height:\s*48px/s);
    expect(CSS).not.toMatch(/\.duel-recent__action\s*\{[^}]*min-height:\s*(?:[0-3]?\d)px/s);
    expect(CSS).toMatch(/\.duel-recent__fallback\s*\{[^}]*min-height:\s*48px/s);
  });

  it('renders up to 5 rows with one lookup action per row: Copy code or New room, never auto-join', () => {
    expect(LOBBY_SOURCE).toContain('readRecentRoomEntries');
    expect(LOBBY_SOURCE).toContain("closest<HTMLButtonElement>('button[data-recent-action]')");
    expect(LOBBY_SOURCE).not.toContain('data-recent-join');
    expect(LOBBY_SOURCE).not.toContain('joinRecentCode');
    expect(LOBBY_SOURCE).toContain('this.recentBox.hidden = rooms.length === 0');
    expect(LOBBY_SOURCE).toContain("btn.dataset.recentAction = 'copy'");
    expect(LOBBY_SOURCE).toContain("btn.dataset.recentAction = 'new'");
    expect(LOBBY_SOURCE).toContain("t('duel.copy', getLang())");
    expect(LOBBY_SOURCE).toContain("t('duel.newRoom', getLang())");
    expect(LOBBY_SOURCE).toContain("t('duel.copied', getLang())");
    expect(LOBBY_SOURCE).toContain("actionBtn.className = 'duel-recent__action'");
    expect(LOBBY_SOURCE).toContain("fallback.className = 'duel-recent__fallback'");
  });

  it('saves a code only in successful create and join paths, keeping save version and DEV tools unchanged', () => {
    // Keep the integration save version at 3 for this local-only feature.
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(GAME_SOURCE.match(/rememberRecentRoomEntry\(res\.room\.code/g)).toHaveLength(2);
    expect(GAME_SOURCE).toContain("this.duelLobbyUI.showErrorKey('duel.errNet');");
  });
});
