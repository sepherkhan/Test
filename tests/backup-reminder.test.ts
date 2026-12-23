import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { encodeSaveCode, importSaveCode } from '../src/backupCode';
import {
  BACKUP_REMINDER_KEYS,
  BK_DAY_TARGET,
  BK_GOT_HIDE_MS,
  BK_LATER_HIDE_MS,
  BK_SHOW_GAP_MS,
  canShowBackupReminder,
  dismissBackupReminder,
  markBackupReminderDone,
  markBackupReminderNeeded,
  markBackupReminderShown,
  readBackupReminder,
  recordBackupCrateOpened,
  recordBackupFinishedRunDay,
} from '../src/game/backupReminder';
import { t } from '../src/game/strings';
import { STORAGE_KEYS } from '../src/game/config';

class MemoryStorage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const storage = new MemoryStorage();
(globalThis as unknown as { window: unknown }).window = { localStorage: storage };

const HTML = readFileSync(path.resolve('index.html'), 'utf8');
const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
const DAY = 24 * 60 * 60 * 1000;
const T = 1_800_000_000_000;

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function makeCode(json: string): string {
  const payload = Buffer.from(json, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `ND1.${fnv1a(payload)}.${payload}`;
}

function decodedPayload(code: string): Record<string, unknown> {
  const payload = code.split('.')[2];
  const b64 = payload.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payload.length % 4)) % 4);
  return JSON.parse(Buffer.from(b64, 'base64').toString('utf8')) as Record<string, unknown>;
}

beforeEach(() => {
  storage.clear();
});

describe('Pass F backup reminder', () => {
  it('uses the exact local keys and reads missing keys as 0 or empty', () => {
    expect(BACKUP_REMINDER_KEYS).toEqual({
      need: 'nd.bk.need',
      last: 'nd.bk.last',
      later: 'nd.bk.later',
      got: 'nd.bk.got',
      off: 'nd.bk.off',
      done: 'nd.bk.done',
      dayCount: 'nd.bk.dayCount',
      dayLast: 'nd.bk.dayLast',
    });
    const state = readBackupReminder();
    expect(state).toEqual({
      need: false,
      last: 0,
      later: 0,
      got: 0,
      off: false,
      done: false,
      dayCount: 0,
      dayLast: '',
    });
    expect(storage.length, 'reading old saves writes no keys').toBe(0);
    expect(canShowBackupReminder(state, T), 'no card before a trigger').toBe(false);
  });

  it('trigger 1: first crate open sets nd.bk.need=1 and allows the card', () => {
    expect(readBackupReminder().need).toBe(false);
    recordBackupCrateOpened();
    expect(storage.getItem('nd.bk.need')).toBe('1');
    expect(readBackupReminder().need).toBe(true);
    expect(canShowBackupReminder(readBackupReminder(), T)).toBe(true);
    recordBackupCrateOpened();
    expect(storage.getItem('nd.bk.need')).toBe('1');
  });

  it('trigger 2: counts finished-run UTC+8 days once per date and triggers on day 3 only', () => {
    const d1 = recordBackupFinishedRunDay('2026-12-16');
    expect(d1.changed).toBe(true);
    expect(d1.state.dayCount).toBe(1);
    expect(d1.state.dayLast).toBe('2026-12-16');
    expect(d1.state.need).toBe(false);
    expect(d1.triggered).toBe(false);

    const again = recordBackupFinishedRunDay('2026-12-16');
    expect(again.changed).toBe(false);
    expect(again.state.dayCount).toBe(1);

    const d2 = recordBackupFinishedRunDay('2026-12-17');
    expect(d2.state.dayCount).toBe(2);
    expect(d2.state.need).toBe(false);

    const d3 = recordBackupFinishedRunDay('2026-12-18');
    expect(d3.state.dayCount).toBe(BK_DAY_TARGET);
    expect(d3.state.need).toBe(true);
    expect(d3.triggered).toBe(true);
    expect(storage.getItem('nd.bk.need')).toBe('1');

    const d4 = recordBackupFinishedRunDay('2026-12-19');
    expect(d4.state.dayCount).toBe(3);
    expect(d4.state.dayLast).toBe('2026-12-19');
    expect(d4.triggered, 'need is already set').toBe(false);

    const bad = recordBackupFinishedRunDay('2026-02-30');
    expect(bad.changed).toBe(false);
    expect(bad.state.dayLast).toBe('2026-12-19');
  });

  it('timing: one show per 7 days, Later hides 7 days, Got it hides 14 days, off and done hide forever', () => {
    markBackupReminderNeeded();
    expect(canShowBackupReminder(readBackupReminder(), T)).toBe(true);
    markBackupReminderShown(T);
    expect(storage.getItem('nd.bk.last')).toBe(String(T));
    expect(canShowBackupReminder(readBackupReminder(), T)).toBe(false);
    expect(canShowBackupReminder(readBackupReminder(), T + BK_SHOW_GAP_MS - 1)).toBe(false);
    expect(canShowBackupReminder(readBackupReminder(), T + BK_SHOW_GAP_MS)).toBe(true);

    dismissBackupReminder('later', T + 1000);
    expect(storage.getItem('nd.bk.later')).toBe(String(T + 1000));
    expect(canShowBackupReminder(readBackupReminder(), T + 1000 + BK_LATER_HIDE_MS - 1)).toBe(false);
    expect(canShowBackupReminder(readBackupReminder(), T + 1000 + BK_LATER_HIDE_MS)).toBe(true);

    dismissBackupReminder('got', T + 2000);
    expect(storage.getItem('nd.bk.got')).toBe(String(T + 2000));
    expect(canShowBackupReminder(readBackupReminder(), T + 2000 + BK_GOT_HIDE_MS - 1)).toBe(false);
    expect(canShowBackupReminder(readBackupReminder(), T + 2000 + BK_GOT_HIDE_MS)).toBe(true);

    dismissBackupReminder('never', T + 3000);
    expect(storage.getItem('nd.bk.off')).toBe('1');
    expect(canShowBackupReminder(readBackupReminder(), T + 9999 * DAY)).toBe(false);

    storage.clear();
    markBackupReminderNeeded();
    markBackupReminderDone();
    expect(storage.getItem('nd.bk.done')).toBe('1');
    expect(canShowBackupReminder(readBackupReminder(), T + 9999 * DAY)).toBe(false);
  });

  it('reload keeps off and done hidden, and reads old saves safely', () => {
    markBackupReminderNeeded();
    dismissBackupReminder('never', T);
    markBackupReminderShown(T);
    expect(canShowBackupReminder(readBackupReminder(), T + 9999 * DAY)).toBe(false);

    storage.clear();
    storage.setItem('nd.bk.need', '1');
    storage.setItem('nd.bk.done', '1');
    expect(canShowBackupReminder(readBackupReminder(), T + 9999 * DAY)).toBe(false);

    storage.clear();
    storage.setItem('nd.bk.need', 'garbage');
    storage.setItem('nd.bk.dayCount', '99');
    storage.setItem('nd.bk.dayLast', 'not-a-date');
    expect(readBackupReminder()).toMatchObject({ need: false, dayCount: 3, dayLast: '' });
  });

  it('strings match the spec and stay inside the text limits', () => {
    expect(t('bk.title', 'en')).toBe('Back up your progress');
    expect(t('bk.title', 'zh')).toBe('备份你的进度');
    expect(t('bk.body', 'en')).toBe('Keep a copy of your save. Export your code in Settings, then use it on a new device.');
    expect(t('bk.body', 'zh')).toBe('请保存一份存档。在设置中导出代码，即可在新设备上使用。');
    expect(t('bk.export', 'en')).toBe('Export code');
    expect(t('bk.export', 'zh')).toBe('导出码');
    expect(t('bk.got', 'en')).toBe('Got it');
    expect(t('bk.got', 'zh')).toBe('知道了');
    expect(t('bk.later', 'en')).toBe('Later');
    expect(t('bk.later', 'zh')).toBe('稍后');
    expect(t('bk.never', 'en')).toBe('Stop reminders');
    expect(t('bk.never', 'zh')).toBe('不再提醒');

    expect(t('bk.title', 'en').length).toBeLessThanOrEqual(24);
    expect([...t('bk.title', 'zh')].length).toBeLessThanOrEqual(8);
    expect(t('bk.body', 'en').length).toBeLessThanOrEqual(110);
    expect([...t('bk.body', 'zh')].length).toBeLessThanOrEqual(44);
    for (const key of ['bk.export', 'bk.got', 'bk.later', 'bk.never']) {
      expect(t(key, 'en').length, key).toBeLessThanOrEqual(16);
      expect([...t(key, 'zh')].length, key).toBeLessThanOrEqual(6);
    }
  });

  it('backup code carries the reminder keys and import/export success sets done', () => {
    storage.setItem('nd.bk.need', '1');
    storage.setItem('nd.bk.last', '1800000000123');
    storage.setItem('nd.bk.later', '1800000000456');
    storage.setItem('nd.bk.got', '1800000000789');
    storage.setItem('nd.bk.off', '0');
    storage.setItem('nd.bk.done', '0');
    storage.setItem('nd.bk.dayCount', '2');
    storage.setItem('nd.bk.dayLast', '2026-12-18');

    const code = encodeSaveCode();
    const payload = decodedPayload(code);
    expect(payload.backupReminder).toEqual({
      need: 1,
      last: 1800000000123,
      later: 1800000000456,
      got: 1800000000789,
      off: 0,
      done: 1,
      dayCount: 2,
      dayLast: '2026-12-18',
    });
    expect(storage.getItem('nd.bk.done'), 'export success marks done').toBe('1');
    expect(encodeSaveCode(), 'export stays deterministic after done is set').toBe(code);

    storage.clear();
    expect(storage.length).toBe(0);
    const result = importSaveCode(code);
    expect(result.ok).toBe(true);
    expect(storage.getItem('nd.bk.need')).toBe('1');
    expect(storage.getItem('nd.bk.last')).toBe('1800000000123');
    expect(storage.getItem('nd.bk.later')).toBe('1800000000456');
    expect(storage.getItem('nd.bk.got')).toBe('1800000000789');
    expect(storage.getItem('nd.bk.off')).toBe('0');
    expect(storage.getItem('nd.bk.dayCount')).toBe('2');
    expect(storage.getItem('nd.bk.dayLast')).toBe('2026-12-18');
    expect(storage.getItem('nd.bk.done'), 'import success forces done=1').toBe('1');
    expect(canShowBackupReminder(readBackupReminder(), T + 9999 * DAY)).toBe(false);
  });

  it('wrong, empty or cancelled import does not set done or hide the reminder', () => {
    storage.setItem('nd.bk.need', '1');
    storage.setItem('nd.bk.dayCount', '1');
    storage.setItem('nd.bk.dayLast', '2026-12-16');

    for (const input of ['', '   ', 'not a code', 'ND1.00000000.abc', null as unknown as string]) {
      const result = importSaveCode(input);
      expect(result.ok).toBe(false);
      expect(storage.getItem('nd.bk.done')).toBeNull();
      expect(storage.getItem('nd.bk.need')).toBe('1');
      expect(storage.getItem('nd.bk.dayCount')).toBe('1');
      expect(storage.getItem('nd.bk.dayLast')).toBe('2026-12-16');
    }
    expect(canShowBackupReminder(readBackupReminder(), T)).toBe(true);
  });

  it('old ND1 codes still import, keep local reminder keys, and set done on success', () => {
    storage.setItem('nd.bk.need', '1');
    storage.setItem('nd.bk.dayCount', '2');
    storage.setItem('nd.bk.dayLast', '2026-12-17');
    const legacy = makeCode(
      JSON.stringify({
        v: 1,
        best: 4321,
        sparks: 99,
        owned: ['ship-starhopper'],
        skin: 'ship-starhopper',
        theme: 'midnight',
        sound: true,
      }),
    );
    const result = importSaveCode(legacy);
    expect(result.ok).toBe(true);
    expect(storage.getItem('nd.bk.need')).toBe('1');
    expect(storage.getItem('nd.bk.dayCount')).toBe('2');
    expect(storage.getItem('nd.bk.dayLast')).toBe('2026-12-17');
    expect(storage.getItem('nd.bk.done')).toBe('1');
  });

  it('Home markup and static CSS match the layout, colours and copy rules', () => {
    expect(HTML).toContain('id="backup-reminder"');
    expect(HTML).toContain('id="btn-bk-got"');
    expect(HTML).toContain('id="btn-bk-export"');
    expect(HTML).toContain('id="btn-bk-later"');
    expect(HTML).toContain('id="btn-bk-never"');
    expect(HTML).toMatch(/id="btn-bk-got"[^>]*aria-label="Got it"/);
    for (const text of [
      'Back up your progress',
      '备份你的进度',
      'Keep a copy of your save. Export your code in Settings, then use it on a new device.',
      '请保存一份存档。在设置中导出代码，即可在新设备上使用。',
      'Export code',
      '导出码',
      'Later',
      '稍后',
      'Stop reminders',
      '不再提醒',
    ]) {
      expect(HTML, text).toContain(text);
    }

    const marker = CSS.indexOf('PASS F BACKUP REMINDER');
    expect(marker).toBeGreaterThan(0);
    const block = CSS.slice(CSS.lastIndexOf('/*', marker));
    expect(block).toContain('width: min(100%, 311px)');
    expect(block).toContain('width: min(100%, 640px)');
    expect(block).toContain('min-height: 196px');
    expect(block).toContain('min-height: 140px');
    expect(block).toContain('padding: 12px');
    expect(block).toContain('border-radius: 16px');
    expect(block).toContain('gap: 8px');
    expect(block).toContain('#1F1A42');
    expect(block).toContain('#2B2456');
    expect(block).toContain('#F4F1FF');
    expect(block).toContain('#A9A3C9');
    expect(block).toContain('#35F2FF');
    expect(block).toContain('#0B0A1F');
    expect(block).toContain('animation: none !important');
    expect(block).toContain('transition: none !important');
    expect(block).not.toContain('@keyframes');
    // Text size follows the app scale and browser root size; title/body never clip or use an ellipsis.
    const titleRule = block.match(/#backup-reminder \.bk-card__title\s*\{([^}]*)\}/s)?.[1] ?? '';
    const bodyRule = block.match(/#backup-reminder \.bk-card__body\s*\{([^}]*)\}/s)?.[1] ?? '';
    expect(titleRule).toContain('font-size: min(calc(1.125rem * var(--text-scale)), 36px)');
    expect(titleRule).toContain('line-height: 1.45');
    expect(titleRule).not.toContain('-webkit-line-clamp');
    expect(titleRule).not.toContain('overflow: hidden');
    expect(bodyRule).toContain('font-size: calc(0.75rem * var(--text-scale))');
    expect(bodyRule).toContain('line-height: 1.45');
    expect(bodyRule).not.toContain('-webkit-line-clamp');
    expect(bodyRule).not.toContain('overflow: hidden');
    expect(block).toContain('min(calc(1.75rem * var(--text-scale)), 32px)');
    expect(block).toContain('font-size: min(calc(0.875rem * var(--text-scale)), 28px)');
    expect(block).not.toContain('text-overflow: ellipsis');
    expect(block).not.toMatch(/(^|[^-])red([^a-z-]|$)|#f00|#ff0000|#ef4444|#e11d48|rgba?\(\s*2[0-9]{2}\s*,\s*[0-5]\d\s*,/i);
    // Mobile: 48 px controls, primary full width, other two in one row.
    expect(block).toContain('width: 48px');
    expect(block).toContain('height: 48px');
    expect(block).toContain('min-height: 48px');
    expect(block).toContain('grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)');
    expect(block).toContain('grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.9fr) minmax(0, 1.2fr)');
    // The reminder sits next to the other Home inline cards, not on a result screen.
    const homeStart = HTML.indexOf('id="screen-menu"');
    const homeEnd = HTML.indexOf('id="screen-duel"');
    const cardAt = HTML.indexOf('id="backup-reminder"');
    expect(cardAt).toBeGreaterThan(homeStart);
    expect(cardAt).toBeLessThan(homeEnd);
    expect(STORAGE_KEYS.save).toBe('neonDodge.save');
  });
});
