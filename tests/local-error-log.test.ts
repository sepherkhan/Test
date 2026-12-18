import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ERROR_LOG_KEY,
  ERROR_LOG_LIMIT,
  ERROR_LOG_MSG_MAX,
  clearErrorLog,
  formatErrorLog,
  formatErrorLogTime,
  installErrorLogCapture,
  normalizeErrorLog,
  readErrorLog,
  recordError,
  sanitizeErrorMessage,
  writeErrorLog,
  type ErrorLogEntry,
} from '../src/game/errorLog';
import { STORAGE_KEYS } from '../src/game/config';
import { SAVE_VERSION, defaultSave } from '../src/game/save';
import { t } from '../src/game/strings';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'errorLog.css'), 'utf8');
const MODULE = readFileSync(path.join(ROOT, 'src', 'game', 'errorLog.ts'), 'utf8');

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function view(overrides: Partial<SettingsView> = {}): SettingsView {
  return {
    volSfx: 70,
    volMusic: 70,
    muted: false,
    lang: 'en',
    calmPlay: false,
    calmSofter: false,
    calmNoBg: false,
    calmSteady: false,
    systemReducedMotion: false,
    name: '',
    textSize: 'm',
    contrast: false,
    ...overrides,
  };
}

const NOW = 1_800_000_000_000;

describe('local error log: storage, trim and privacy', () => {
  it('uses only nd.err.log, limit 20 and msg max 120 with SAVE_VERSION 3 untouched', () => {
    expect(ERROR_LOG_KEY).toBe('nd.err.log');
    expect(STORAGE_KEYS.errorLog).toBe('nd.err.log');
    expect(ERROR_LOG_LIMIT).toBe(20);
    expect(ERROR_LOG_MSG_MAX).toBe(120);
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(defaultSave()).not.toHaveProperty('errorLog');
    expect(Object.keys(defaultSave())).not.toContain('errLog');
    expect(MODULE).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
    expect(MODULE).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/);
    const storage = memoryStorage();
    recordError('playing', new Error('boom'), { storage, now: NOW });
    expect(storage.getItem(ERROR_LOG_KEY)).toBeTruthy();
    const raw = storage.getItem(ERROR_LOG_KEY)!;
    expect(raw).toContain('boom');
    expect(normalizeErrorLog(raw)[0]).toEqual({ t: NOW, screen: 'playing', msg: 'boom' });
  });

  it('keeps the last 20 errors and drops the oldest after 25 errors', () => {
    const storage = memoryStorage();
    for (let i = 0; i < 25; i++) {
      recordError('playing', new Error(`error-${i}`), { storage, now: NOW + i });
    }
    const entries = readErrorLog(storage);
    expect(entries).toHaveLength(20);
    expect(entries[0].msg).toBe('error-5');
    expect(entries[19].msg).toBe('error-24');
    expect(entries.map((e) => e.msg)).toEqual(Array.from({ length: 20 }, (_, i) => `error-${i + 5}`));
    expect(Object.keys(JSON.parse(storage.getItem(ERROR_LOG_KEY)!) as object[]).length).toBe(20);
    const stored = JSON.parse(storage.getItem(ERROR_LOG_KEY)!) as Array<Record<string, unknown>>;
    for (const entry of stored) {
      expect(Object.keys(entry).sort()).toEqual(['msg', 'screen', 't']);
      expect(typeof entry.t).toBe('number');
      expect(typeof entry.screen).toBe('string');
      expect(typeof entry.msg).toBe('string');
    }
  });

  it('sends nothing: capture listeners and recordError use only local storage', () => {
    const storage = memoryStorage();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const target = window;
    const stop = installErrorLogCapture({
      resolveContext: () => ({ screen: 'playing' }),
      storage,
      now: () => NOW,
      target,
      consoleTarget: { error: vi.fn() } as unknown as Console,
    });
    target.dispatchEvent(new ErrorEvent('error', { message: 'boom', error: new Error('boom') }));
    recordError('menu', new Error('second'), { storage, now: NOW + 1 });
    stop();
    expect(readErrorLog(storage).map((e) => e.msg)).toEqual(['boom', 'second']);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps messages short, one line, max 120 chars, with no private values or save contents', () => {
    const long = 'long message '.repeat(30);
    expect(sanitizeErrorMessage(long).length).toBe(120);
    expect(sanitizeErrorMessage('x'.repeat(300)).length).toBe(120);
    expect(sanitizeErrorMessage('Rk9PREVBQUNLVVAlQUJDREVGR0g=')).not.toContain('Rk9PREVBQUNLVVAlQUJDREVGR0g');
    expect(sanitizeErrorMessage('line one\nline two')).toBe('line one');
    expect(sanitizeErrorMessage(new Error('boom | pipe')).length).toBeLessThanOrEqual(120);
    expect(sanitizeErrorMessage(new Error('boom | pipe'))).not.toContain('|');

    const privateTerms = ['Alice', 'ABCD', 'long duel code 123'];
    const cleaned = sanitizeErrorMessage(
      new Error('Player Alice failed in room ABCD with code long duel code 123'),
      privateTerms,
    );
    expect(cleaned).not.toContain('Alice');
    expect(cleaned).not.toContain('ABCD');
    expect(cleaned).not.toContain('long duel code 123');
    expect(cleaned).toContain('failed');

    const saveish = sanitizeErrorMessage(
      new Error('Bad save {"sparks":999,"owned":["secret"]} backup code Rk9PREVBQUNLVVAlQUJDREVGR0g='),
    );
    expect(saveish).not.toContain('sparks');
    expect(saveish).not.toContain('secret');
    expect(saveish).not.toContain('Rk9PREVBQUNLVVAlQUJDREVGR0g');
    expect(sanitizeErrorMessage('Username Bob name=Carol room code: E7K2').toLowerCase()).not.toContain('bob');
    expect(sanitizeErrorMessage('Username Bob name=Carol room code: E7K2')).not.toContain('Carol');
    expect(sanitizeErrorMessage('Username Bob name=Carol room code: E7K2')).not.toContain('E7K2');

    const storage = memoryStorage();
    recordError('settings', new Error('Alice saw {"sparks":42} ABCD'), {
      storage,
      now: NOW,
      privateTerms: ['Alice', 'ABCD'],
    });
    const raw = storage.getItem(ERROR_LOG_KEY)!;
    expect(raw).not.toContain('Alice');
    expect(raw).not.toContain('ABCD');
    expect(raw).not.toContain('sparks');
    expect(readErrorLog(storage)[0].msg.length).toBeLessThanOrEqual(120);
  });

  it('returns [] for missing, bad or unknown storage data without rewriting it', () => {
    const empty = memoryStorage();
    expect(readErrorLog(empty)).toEqual([]);
    expect(normalizeErrorLog(null)).toEqual([]);
    expect(normalizeErrorLog('not json')).toEqual([]);
    expect(normalizeErrorLog({ a: 1 })).toEqual([]);
    expect(normalizeErrorLog([null, 3, { msg: 5 }, { msg: 'ok', t: 'bad', screen: '!!' }])).toEqual([
      { t: 0, screen: 'app', msg: 'ok' },
    ]);
    const storage = memoryStorage({ [ERROR_LOG_KEY]: '{bad json' });
    expect(readErrorLog(storage)).toEqual([]);
    expect(storage.getItem(ERROR_LOG_KEY)).toBe('{bad json');
    const blocked = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
      removeItem() {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(readErrorLog(blocked)).toEqual([]);
    expect(clearErrorLog(blocked)).toBe(false);
    expect(writeErrorLog([{ t: NOW, screen: 'menu', msg: 'x' }], blocked)).toBe(false);
  });

  it('storage full: skips the write, keeps the old log and never crashes', () => {
    const base = memoryStorage({ [ERROR_LOG_KEY]: JSON.stringify([{ t: NOW, screen: 'menu', msg: 'old' }]) });
    const full = {
      get length() {
        return base.length;
      },
      clear() {
        base.clear();
      },
      getItem(key: string) {
        return base.getItem(key);
      },
      key(index: number) {
        return base.key(index);
      },
      removeItem(key: string) {
        base.removeItem(key);
      },
      setItem() {
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      },
    } as unknown as Storage;
    expect(() => recordError('playing', new Error('new'), { storage: full, now: NOW + 1 })).not.toThrow();
    expect(readErrorLog(full)).toEqual([{ t: NOW, screen: 'menu', msg: 'old' }]);
    const stop = installErrorLogCapture({
      resolveContext: () => ({ screen: 'playing' }),
      storage: full,
      target: window,
      consoleTarget: { error: vi.fn() } as unknown as Console,
    });
    expect(() => window.dispatchEvent(new ErrorEvent('error', { message: 'new' }))).not.toThrow();
    stop();
    expect(readErrorLog(full)[0].msg).toBe('old');
  });

  it('clears only the local key and formats equal entries', () => {
    const storage = memoryStorage({ other: 'keep', [ERROR_LOG_KEY]: '[]' });
    recordError('playing', new Error('one'), { storage, now: NOW });
    recordError('menu', new Error('two'), { storage, now: NOW + 1000 });
    expect(clearErrorLog(storage)).toBe(true);
    expect(storage.getItem(ERROR_LOG_KEY)).toBe('[]');
    expect(readErrorLog(storage)).toEqual([]);
    expect(storage.getItem('other')).toBe('keep');
  });
});

describe('local error log: capture context and no side effects', () => {
  it('logs window errors and rejections with the live screen and redacts private terms', () => {
    const storage = memoryStorage();
    const target = window;
    const stop = installErrorLogCapture({
      resolveContext: () => ({ screen: 'playing', privateTerms: ['Alice', 'K9Q2'] }),
      storage,
      now: () => NOW,
      target,
      consoleTarget: { error: vi.fn() } as unknown as Console,
    });
    target.dispatchEvent(new ErrorEvent('error', { message: 'raw', error: new Error('Alice hit K9Q2') }));
    const ev = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(ev, 'reason', { value: new Error('saved') });
    target.dispatchEvent(ev);
    stop();
    const entries = readErrorLog(storage);
    expect(entries).toHaveLength(2);
    expect(entries[0].screen).toBe('playing');
    expect(entries[0].msg).not.toContain('Alice');
    expect(entries[0].msg).not.toContain('K9Q2');
    expect(entries[1].msg).toBe('saved');
  });

  it('console.error is logged locally and still forwarded', () => {
    const storage = memoryStorage();
    const original = vi.fn();
    const consoleTarget = { error: original } as unknown as Console;
    const stop = installErrorLogCapture({
      resolveContext: () => ({ screen: 'menu' }),
      storage,
      now: () => NOW,
      target: window,
      consoleTarget,
    });
    consoleTarget.error('boom', 'extra');
    stop();
    expect(original).toHaveBeenCalledWith('boom', 'extra');
    expect(readErrorLog(storage).map((e) => e.msg)).toEqual(['boom extra']);
  });
});

describe('local error log: Settings section, copy and clear', () => {
  let ui: SettingsUI | null = null;
  let viewState: SettingsView;
  let handlers: SettingsHandlers;

  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = '';
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
    viewState = view();
    const make = () => vi.fn();
    handlers = {
      onBack: make(),
      onVolSfx: make(),
      onVolMusic: make(),
      onMute: make(),
      onLang: make(),
      onCalmPlay: make(),
      onCalmSofter: make(),
      onCalmNoBg: make(),
      onCalmSteady: make(),
      onTextSize: make(),
      onContrast: make(),
      onQuietHub: make(),
      onName: vi.fn(() => ''),
      onReset: make(),
      onDataChanged: make(),
    };
    ui = new SettingsUI(handlers);
    ui.open(viewState);
  });

  afterEach(() => {
    ui?.destroy();
    ui = null;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function el<T extends HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  it('is the last Settings section below Help; all earlier sections stay in place', () => {
    const screen = document.getElementById('screen-settings')!;
    const body = screen.querySelector('#set-body')!;
    const groups = Array.from(screen.querySelectorAll<HTMLElement>('.set-group'));
    expect(groups.map((g) => g.dataset.group)).toEqual([
      'display',
      'appearance',
      'language',
      'sound',
      'controls',
      'calm',
      'names',
      'backup',
      'legal',
      'about',
      'danger',
      'errorlog',
    ]);
    expect(body.lastElementChild).toBe(groups[11]);
    expect(groups[11].id).toBe('settings-error-log');
    const help = screen.querySelector('.settings-group--help')!;
    expect(help.compareDocumentPosition(groups[11]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(groups[0].dataset.group).toBe('display');
    expect(el('set-g-errorlog').textContent).toBe('Error log');
    expect(el('error-log-empty').textContent).toBe('No errors on this device.');
    expect(el('btn-error-log-copy').textContent).toBe('Copy');
    expect(el('btn-error-log-clear').textContent).toBe('Clear');
    expect(el('error-log-confirm-text').textContent).toBe('Clear the error log?');
    expect(document.querySelector('.errorlog-note')?.textContent).toBe('Stored on this device only.');
    expect(t('set.group.errorLog', 'zh')).toBe('错误记录');
    expect(t('set.errorLog.empty', 'zh')).toBe('此设备上没有错误记录。');
    expect(t('set.errorLog.copy', 'zh')).toBe('复制');
    expect(t('set.errorLog.clear', 'zh')).toBe('清除');
    expect(t('set.errorLog.clearConfirm', 'zh')).toBe('清除错误记录？');
    expect(t('set.errorLog.note', 'zh')).toBe('仅保存在此设备上。');
  });

  it('shows the empty message, then rows (48 px min in static CSS) when errors exist', () => {
    expect(el<HTMLElement>('error-log-empty').hidden).toBe(false);
    expect(el<HTMLElement>('error-log-list').hidden).toBe(true);
    recordError('playing', new Error('boom'), { now: NOW });
    ui!.setView(viewState);
    expect(el<HTMLElement>('error-log-empty').hidden).toBe(true);
    expect(el<HTMLElement>('error-log-list').hidden).toBe(false);
    expect(el('error-log-list').querySelectorAll('.errorlog-row')).toHaveLength(1);
    expect(el('error-log-list').textContent).toContain('playing');
    expect(el('error-log-list').textContent).toContain('boom');
    expect(el('error-log-list').textContent).toContain(formatErrorLogTime(NOW));

    expect(CSS).toMatch(/\.errorlog-row\s*\{[^}]*min-height:\s*48px;/s);
    expect(CSS).toMatch(/\.errorlog-btn\s*\{[^}]*min-width:\s*48px\s*(?:!important\s*)?;[^}]*min-height:\s*48px\s*(?:!important\s*)?;/s);
    expect(CSS).toMatch(/\.errorlog-actions[\s\S]*?flex-wrap:\s*nowrap;/);
    expect(CSS).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]*transition:\s*none\s*!important/);
    expect(CSS).not.toMatch(/#ff0000|#ff[0-3][0-9a-f]{3}\b|rgb\(\s*2[0-3][0-9]\s*,/i);
    const transitions = Array.from(CSS.matchAll(/transition:\s*([^;]+);/g)).map((m) => m[1].trim());
    const animations = Array.from(CSS.matchAll(/animation:\s*([^;]+);/g)).map((m) => m[1].trim());
    expect(transitions.length).toBeGreaterThan(0);
    expect(animations.length).toBeGreaterThan(0);
    expect(transitions.every((value) => value.startsWith('none'))).toBe(true);
    expect(animations.every((value) => value.startsWith('none'))).toBe(true);
  });

  it('copy outputs one `time | screen | message` line per entry and makes zero network calls', async () => {
    const storage = memoryStorage();
    recordError('playing', new Error('boom one'), { storage, now: NOW });
    recordError('settings', new Error('boom two'), { storage, now: NOW + 1000 });
    const entries = readErrorLog(storage);
    window.localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(entries));
    ui!.setView(viewState);
    const writes: string[] = [];
    const writeText = vi.fn(async (text: string) => {
      writes.push(text);
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    el<HTMLButtonElement>('btn-error-log-copy').click();
    await Promise.resolve();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    const lines = writes[0].split('\n');
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line.split(' | ')).toHaveLength(3);
    expect(lines[0]).toBe(`${formatErrorLogTime(NOW)} | playing | boom one`);
    expect(lines[1]).toBe(`${formatErrorLogTime(NOW + 1000)} | settings | boom two`);
    expect(formatErrorLog(entries)).toBe(writes[0]);
  });

  it('Clear asks first, cancel keeps entries, and confirm empties the log', () => {
    recordError('playing', new Error('keep me'), { now: NOW });
    ui!.setView(viewState);
    expect(el<HTMLElement>('error-log-list').querySelectorAll('.errorlog-row')).toHaveLength(1);
    expect(el<HTMLElement>('error-log-confirm').hidden).toBe(true);

    el<HTMLButtonElement>('btn-error-log-clear').click();
    expect(el<HTMLElement>('error-log-confirm').hidden).toBe(false);
    expect(el<HTMLElement>('error-log-actions').hidden).toBe(true);
    expect(el('error-log-confirm-text').textContent).toBe('Clear the error log?');
    expect(readErrorLog()).toHaveLength(1);
    expect(el<HTMLElement>('error-log-list').querySelectorAll('.errorlog-row')).toHaveLength(1);

    el<HTMLButtonElement>('btn-error-log-clear-cancel').click();
    expect(el<HTMLElement>('error-log-confirm').hidden).toBe(true);
    expect(el<HTMLElement>('error-log-actions').hidden).toBe(false);
    expect(readErrorLog()).toHaveLength(1);

    el<HTMLButtonElement>('btn-error-log-clear').click();
    el<HTMLButtonElement>('btn-error-log-clear-confirm').click();
    expect(window.localStorage.getItem(ERROR_LOG_KEY)).toBe('[]');
    expect(readErrorLog()).toEqual([]);
    expect(el<HTMLElement>('error-log-confirm').hidden).toBe(true);
    expect(el<HTMLElement>('error-log-actions').hidden).toBe(false);
    expect(el<HTMLElement>('error-log-list').hidden).toBe(true);
    expect(el<HTMLElement>('error-log-empty').hidden).toBe(false);
    expect(el('error-log-empty').textContent).toBe('No errors on this device.');
  });

  it('updates the list live when a new error is recorded and keeps Chinese labels exact', () => {
    viewState = view({ lang: 'zh' });
    ui!.setView(viewState);
    expect(el('set-g-errorlog').textContent).toBe('错误记录');
    expect(el('error-log-empty').textContent).toBe('此设备上没有错误记录。');
    expect(el('btn-error-log-copy').textContent).toBe('复制');
    expect(el('btn-error-log-clear').textContent).toBe('清除');
    expect(el('error-log-confirm-text').textContent).toBe('清除错误记录？');
    expect(document.querySelector('.errorlog-note')?.textContent).toBe('仅保存在此设备上。');
    recordError('playing', new Error('boom'), { now: NOW });
    expect(el<HTMLElement>('error-log-list').querySelectorAll('.errorlog-row')).toHaveLength(1);
    expect(el<HTMLElement>('error-log-empty').hidden).toBe(true);
  });
});
