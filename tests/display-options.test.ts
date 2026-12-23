import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_TEXT_SIZE,
  DISPLAY_KEYS,
  TEXT_SIZES,
  TEXT_SIZE_SCALE,
  applyDisplayOptions,
  normalizeTextSize,
  parseContrast,
  readStoredContrast,
  readStoredTextSize,
  writeStoredContrast,
  writeStoredTextSize,
} from '../src/game/displayOptions';
import { SAVE_VERSION, SaveStore, defaultSave, sanitizeSave } from '../src/game/save';
import { t } from '../src/game/strings';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const STYLE = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const SETTINGS_CSS = readFileSync(path.join(ROOT, 'src', 'settings.css'), 'utf8');
const SETTINGS_SOURCE = readFileSync(path.join(ROOT, 'src', 'ui', 'settings.ts'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'game.ts'), 'utf8');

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('display options: values, keys and storage', () => {
  it('has exact keys, three sizes, Medium default and a max +15% scale', () => {
    expect(DISPLAY_KEYS).toEqual({ textSize: 'nd.set.textSize', contrast: 'nd.set.contrast' });
    expect(TEXT_SIZES).toEqual(['s', 'm', 'l']);
    expect(DEFAULT_TEXT_SIZE).toBe('m');
    expect(TEXT_SIZE_SCALE.s).toBeLessThan(1);
    expect(TEXT_SIZE_SCALE.m).toBe(1);
    expect(TEXT_SIZE_SCALE.l).toBeGreaterThan(1);
    expect(TEXT_SIZE_SCALE.l).toBeLessThanOrEqual(1.15);
    expect(TEXT_SIZE_SCALE.l).toBeCloseTo(1.15, 5);
  });

  it('turns unknown text sizes into "m" and parses contrast booleans', () => {
    expect(normalizeTextSize('s')).toBe('s');
    expect(normalizeTextSize('m')).toBe('m');
    expect(normalizeTextSize('l')).toBe('l');
    for (const bad of ['', 'S', 'xl', 'large', null, undefined, 3, {}]) {
      expect(normalizeTextSize(bad)).toBe('m');
    }
    expect(parseContrast(true)).toBe(true);
    expect(parseContrast('true')).toBe(true);
    expect(parseContrast('1')).toBe(true);
    expect(parseContrast('on')).toBe(true);
    expect(parseContrast(false)).toBe(false);
    expect(parseContrast('false')).toBe(false);
    expect(parseContrast('0')).toBe(false);
    expect(parseContrast('bogus')).toBe(false);
    expect(parseContrast(null)).toBe(false);
  });

  it('reads and writes nd.set.textSize and nd.set.contrast; unknown stored text size = "m"', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    expect(readStoredTextSize()).toBe('m');
    expect(readStoredContrast()).toBe(false);

    expect(writeStoredTextSize('l')).toBe(true);
    expect(storage.getItem('nd.set.textSize')).toBe('l');
    expect(readStoredTextSize()).toBe('l');
    expect(writeStoredTextSize('s')).toBe(true);
    expect(storage.getItem('nd.set.textSize')).toBe('s');

    expect(writeStoredContrast(true)).toBe(true);
    expect(storage.getItem('nd.set.contrast')).toBe('true');
    expect(readStoredContrast()).toBe(true);
    expect(writeStoredContrast(false)).toBe(true);
    expect(storage.getItem('nd.set.contrast')).toBe('false');

    storage.setItem('nd.set.textSize', 'huge');
    expect(readStoredTextSize()).toBe('m');
    storage.setItem('nd.set.textSize', '');
    expect(readStoredTextSize()).toBe('m');
    storage.setItem('nd.set.contrast', 'nope');
    expect(readStoredContrast()).toBe(false);
  });

  it('keeps the old value when the localStorage write fails', () => {
    const storage = memoryStorage({ 'nd.set.textSize': 's', 'nd.set.contrast': 'false' });
    const originalSet = storage.setItem.bind(storage);
    storage.setItem = (key: string, value: string) => {
      if (key === 'nd.set.textSize' || key === 'nd.set.contrast') throw new Error('quota');
      originalSet(key, value);
    };
    vi.stubGlobal('window', { localStorage: storage });
    expect(writeStoredTextSize('l')).toBe(false);
    expect(storage.getItem('nd.set.textSize')).toBe('s');
    expect(readStoredTextSize()).toBe('s');
    expect(writeStoredContrast(true)).toBe(false);
    expect(storage.getItem('nd.set.contrast')).toBe('false');
    expect(readStoredContrast()).toBe(false);
  });

  it('applies dataset flags to both html and #app, normalizing unknown values', () => {
    const html = { dataset: {} as Record<string, string> };
    const app = { dataset: {} as Record<string, string> };
    const out = applyDisplayOptions({ textSize: 'xl' as never, contrast: 1 as never }, html as never, app as never);
    expect(out).toEqual({ textSize: 'm', contrast: true });
    expect(html.dataset).toEqual({ textSize: 'm', contrast: 'true' });
    expect(app.dataset).toEqual({ textSize: 'm', contrast: 'true' });
    applyDisplayOptions({ textSize: 'l', contrast: false }, html as never, app as never);
    expect(html.dataset).toEqual({ textSize: 'l', contrast: 'false' });
    expect(app.dataset).toEqual({ textSize: 'l', contrast: 'false' });
  });
});

describe('display options: save version 3 and migration', () => {
  it('bumps SAVE_VERSION to 3 with Medium/off defaults and sanitizes bad values', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    const fresh = defaultSave();
    expect(fresh.v).toBe(3);
    expect(fresh.textSize).toBe('m');
    expect(fresh.textSizeAt).toBe(0);
    expect(fresh.contrast).toBe(false);
    expect(fresh.contrastAt).toBe(0);
    expect(sanitizeSave({ v: 2, best: 10, textSize: 'giant', contrast: 'yes' })).toMatchObject({
      v: 3,
      textSize: 'm',
      contrast: false,
    });
    expect(sanitizeSave({ textSize: 'l', contrast: true })).toMatchObject({ textSize: 'l', contrast: true });
  });

  it('migrates an old v2 save to v3 and writes both display keys', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    storage.setItem(
      'neonDodge.save',
      JSON.stringify({ v: 2, best: 55, sparks: 12, owned: ['ship-starhopper'], onboarded: true }),
    );
    const store = new SaveStore();
    expect(store.current.v).toBe(3);
    expect(store.current.textSize).toBe('m');
    expect(store.current.contrast).toBe(false);
    expect(JSON.parse(storage.getItem('neonDodge.save')!).v).toBe(3);
    expect(storage.getItem('nd.set.textSize')).toBe('m');
    expect(storage.getItem('nd.set.contrast')).toBe('false');
  });

  it('boots from nd.set.* keys, including an existing save, and unknown text size = "m"', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    const existing = defaultSave();
    existing.textSize = 's';
    existing.contrast = false;
    storage.setItem('neonDodge.save', JSON.stringify(existing));
    storage.setItem('nd.set.textSize', 'l');
    storage.setItem('nd.set.contrast', 'true');
    let store = new SaveStore();
    expect(store.current.textSize).toBe('l');
    expect(store.current.contrast).toBe(true);

    storage.setItem('nd.set.textSize', 'weird');
    storage.setItem('nd.set.contrast', 'maybe');
    store = new SaveStore();
    expect(store.current.textSize).toBe('m');
    expect(store.current.contrast).toBe(false);
  });

  it('persists size and contrast with timestamps and keeps old values on write failure', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    const store = new SaveStore();
    store.setTextSize('l');
    store.setContrast(true);
    expect(store.current.textSize).toBe('l');
    expect(store.current.contrast).toBe(true);
    expect(store.current.textSizeAt).toBeGreaterThan(0);
    expect(store.current.contrastAt).toBeGreaterThan(0);
    expect(storage.getItem('nd.set.textSize')).toBe('l');
    expect(storage.getItem('nd.set.contrast')).toBe('true');

    const reloaded = new SaveStore();
    expect(reloaded.current.textSize).toBe('l');
    expect(reloaded.current.contrast).toBe(true);

    const originalSet = storage.setItem.bind(storage);
    storage.setItem = (key: string, value: string) => {
      if (key === 'nd.set.textSize' || key === 'nd.set.contrast') throw new Error('quota');
      originalSet(key, value);
    };
    store.setTextSize('s');
    store.setContrast(false);
    expect(store.current.textSize).toBe('l');
    expect(store.current.contrast).toBe(true);
    expect(storage.getItem('nd.set.textSize')).toBe('l');
    expect(storage.getItem('nd.set.contrast')).toBe('true');

    storage.setItem = originalSet;
    store.setTextSize('unknown' as never);
    expect(store.current.textSize).toBe('m');
  });
});

describe('display options: strings, markup and tokens', () => {
  it('has the exact EN and zh strings from the brief', () => {
    const expected: Array<[string, string, string]> = [
      ['set.textSize', 'Text size', '字号'],
      ['set.textSize.small', 'Small', '小'],
      ['set.textSize.medium', 'Medium', '中'],
      ['set.textSize.large', 'Large', '大'],
      ['set.textSize.s', 'Small', '小'],
      ['set.textSize.m', 'Medium', '中'],
      ['set.textSize.l', 'Large', '大'],
      ['set.contrast', 'Higher contrast', '更高对比度'],
      ['set.higherContrast', 'Higher contrast', '更高对比度'],
      ['set.group.display', 'Display', '显示'],
    ];
    for (const [key, en, zh] of expected) {
      expect(t(key, 'en'), key).toBe(en);
      expect(t(key, 'zh'), key).toBe(zh);
    }
  });

  it('puts Display first with Text size segments, live sample line, then Higher contrast', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const screen = doc.getElementById('screen-settings')!;
    const groups = Array.from(screen.querySelectorAll<HTMLElement>('.set-group'));
    expect(groups[0].dataset.group).toBe('display');
    const display = groups[0];
    expect(display.querySelector('.set-group__title')?.textContent?.trim()).toBe('Display');

    const rowGroups = Array.from(display.querySelectorAll<HTMLElement>('.set-row-group'));
    expect(rowGroups.length).toBe(3);
    expect(rowGroups[0].querySelector('#set-text-size-label')?.textContent?.trim()).toBe('Text size');
    const segs = Array.from(rowGroups[0].querySelectorAll<HTMLButtonElement>('.set-textsize__btn'));
    expect(segs.map((b) => b.id)).toEqual(['set-text-s', 'set-text-m', 'set-text-l']);
    expect(segs.map((b) => b.dataset.size)).toEqual(['s', 'm', 'l']);
    expect(segs.map((b) => b.textContent?.trim())).toEqual(['Small', 'Medium', 'Large']);
    expect(segs.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(rowGroups[0].querySelectorAll<HTMLInputElement>('input[type="radio"]').length).toBe(0);

    expect(rowGroups[1].querySelector('#set-text-sample')?.textContent?.trim()).toBe(
      'Sample text: clear and easy to read.',
    );
    expect(rowGroups[1].querySelector('#set-text-sample')?.getAttribute('aria-live')).toBe('polite');

    expect(rowGroups[2].querySelector('label[for="set-contrast"]')?.textContent?.trim()).toBe('Higher contrast');
    const toggle = rowGroups[2].querySelector<HTMLInputElement>('#set-contrast');
    expect(toggle?.type).toBe('checkbox');
    expect(toggle?.checked).toBe(false);

    expect(SETTINGS_SOURCE).toContain("normalizeTextSize(btn.dataset.size)");
    expect(SETTINGS_SOURCE).toContain("this.handlers.onTextSize?.(size)");
    expect(SETTINGS_SOURCE).toContain("this.handlers.onContrast?.(this.contrast)");
  });

  it('styles the segments at 44 px high and scales only font sizes through --text-scale', () => {
    const segBlock = SETTINGS_CSS.match(/\.set-textsize__btn\s*\{([^}]*)\}/);
    expect(segBlock).not.toBeNull();
    expect(segBlock![1]).toMatch(/height:\s*44px;/);
    expect(segBlock![1]).toMatch(/min-height:\s*44px;/);
    expect(SETTINGS_CSS).toMatch(/\.set-textsize\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s);
    expect(SETTINGS_CSS).toContain('.set-sample');
    expect(STYLE).toContain('--text-scale: 1;');
    expect(STYLE).toMatch(/html\[data-text-size='s'\]\s*\{[^}]*--text-scale:\s*0\.92;/);
    expect(STYLE).toMatch(/html\[data-text-size='l'\]\s*\{[^}]*--text-scale:\s*1\.15;/);
    expect(STYLE).toMatch(/font-size:\s*calc\(\([^)]+\)\s*\*\s*var\(--text-scale\)\)/);
    // No layout metric uses --text-scale: only font-size declarations may read it.
    const nonFontScaleUse = STYLE.split('\n').filter((line) => line.includes('var(--text-scale)') && !line.includes('font-size:'));
    expect(nonFontScaleUse).toEqual([]);
    expect(SETTINGS_CSS.split('\n').filter((line) => line.includes('var(--text-scale)') && !line.includes('font-size:'))).toEqual([]);
    // Mode card titles keep whole words at Large text; the Campaign title fits the narrow card.
    expect(STYLE).toMatch(/html\[data-text-size='l'\] \.mode-cards \.mode-card__title,\s*html\[data-text-size='l'\] \.mode-card-quick \.mode-card__title\s*\{[^}]*overflow-wrap:\s*normal;[^}]*word-break:\s*keep-all;/s);
    expect(STYLE).toMatch(/html\[data-text-size='l'\] \.mode-card--campaign \.mode-card__title\s*\{[^}]*font-size:\s*min\(calc\(1\.25rem \* var\(--text-scale\)\), 21px\);/s);
  });

  it('swaps the contrast tokens exactly and keeps red out of the higher-contrast rules', () => {
    const blockMatch = STYLE.match(/html\[data-contrast='true'\],\s*#app\[data-contrast='true'\]\s*\{([^}]*)\}/);
    expect(blockMatch).not.toBeNull();
    const block = blockMatch![1];
    expect(block).toMatch(/--bg-0:\s*#0B0A1F;/i);
    expect(block).toMatch(/--text:\s*#F4F1FF;/i);
    expect(block).toMatch(/--muted:\s*#D8D4EC;/i);
    expect(block).toMatch(/--panel:\s*#1F1A42;/i);
    expect(block).toMatch(/--accent:\s*#35F2FF;/i);
    expect(block).toMatch(/--red:\s*#35F2FF;/i);
    expect(block).not.toMatch(/#ff2d55|#ff6b81|#f472b6|#ff3ea5|#ffb3bd/i);
    expect(GAME_SOURCE).toContain('applyDisplayOptions(');
    expect(GAME_SOURCE).toContain('writeStoredTextSize(next)');
    expect(GAME_SOURCE).toContain('writeStoredContrast(next)');
  });
});
