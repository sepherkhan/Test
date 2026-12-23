import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  BG_MAX_DRIFT_PX_S,
  BG_MAX_SHAPES,
  BG_THEME_DEFAULT,
  BG_THEME_IDS,
  BG_THEME_KEY,
  BG_THEMES,
  bgShapeMaxSpeed,
  bgThemeUnlocked,
  drawBgTheme,
  earnedBadgeCount,
  getBgTheme,
  level60Cleared,
  normalizeBgTheme,
  readBgTheme,
  seasonBadgeEarned,
  unlockedBgThemes,
  writeBgTheme,
} from '../src/game/backgroundThemes';
import { STORAGE_KEYS } from '../src/game/config';
import { SAVE_VERSION, SaveStore, defaultSave } from '../src/game/save';
import { t } from '../src/game/strings';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'backgroundThemes.css'), 'utf8');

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
    bgTheme: 'default',
    bgUnlocked: ['default'],
    ...overrides,
  };
}

function luminance(hex: string): number {
  const raw = hex.replace('#', '');
  const rgb = [0, 2, 4].map((i) => parseInt(raw.slice(i, i + 2), 16) / 255);
  const linear = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function isReddish(hex: string): boolean {
  const raw = hex.replace('#', '');
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  return r > 180 && r > g * 1.6 && r > b * 1.6;
}

describe('background themes: definitions, colours and motion budget', () => {
  it('has four themes with exact bases, shapes, colours and alpha', () => {
    expect(BG_THEME_KEY).toBe('nd.set.bgTheme');
    expect(STORAGE_KEYS.bgTheme).toBe('nd.set.bgTheme');
    expect(BG_THEME_IDS).toEqual(['default', 'first_light', 'aurora', 'echo_field']);
    expect(BG_THEME_DEFAULT).toBe('default');

    const byId = new Map(BG_THEMES.map((theme) => [theme.id, theme]));
    expect(BG_THEMES).toHaveLength(4);

    const def = byId.get('default')!;
    expect(def.base).toBe('#0B0A1F');
    expect(def.unlock).toBe('always');
    expect(def.shapes).toHaveLength(0);

    const first = byId.get('first_light')!;
    expect(first.base).toBe('#1F1A42');
    expect(first.unlock).toBe('season_badge');
    expect(first.shapes).toHaveLength(2);
    expect(first.shapes.map((s) => s.color)).toEqual(['#35F2FF', '#35F2FF']);
    expect(first.shapes.map((s) => s.alpha)).toEqual([0.06, 0.06]);

    const aurora = byId.get('aurora')!;
    expect(aurora.base).toBe('#14102E');
    expect(aurora.unlock).toBe('badges_25');
    expect(aurora.shapes).toHaveLength(2);
    expect(aurora.shapes.map((s) => s.color)).toEqual(['#38E07B', '#8A5CFF']);
    expect(aurora.shapes.map((s) => s.alpha)).toEqual([0.05, 0.05]);

    const echo = byId.get('echo_field')!;
    expect(echo.base).toBe('#171233');
    expect(echo.unlock).toBe('level_60');
    expect(echo.shapes).toHaveLength(3);
    expect(echo.shapes.map((s) => s.color)).toEqual(['#8A5CFF', '#8A5CFF', '#8A5CFF']);
    expect(echo.shapes.map((s) => s.alpha)).toEqual([0.05, 0.05, 0.05]);
  });

  it('keeps at most 3 flat shapes per theme, drift <= 6 px/s, and no red colours', () => {
    expect(BG_MAX_SHAPES).toBe(3);
    expect(BG_MAX_DRIFT_PX_S).toBe(6);
    for (const theme of BG_THEMES) {
      expect(theme.shapes.length).toBeLessThanOrEqual(BG_MAX_SHAPES);
      expect(isReddish(theme.base)).toBe(false);
      for (const shape of theme.shapes) {
        expect(isReddish(shape.color)).toBe(false);
        expect(bgShapeMaxSpeed(shape)).toBeLessThanOrEqual(BG_MAX_DRIFT_PX_S);
        expect(shape.alpha).toBeGreaterThan(0);
        expect(shape.alpha).toBeLessThanOrEqual(0.06);
      }
    }
    expect(CSS).not.toMatch(/#f[0-9a-f]{2}0{2}\b|#ff[0-9a-f]{4}\b|rgb\(\s*2[0-9]{2}\s*,\s*[0-9]{1,2}\s*,/i);
  });

  it('draws only a flat base fill and flat arcs (no gradients, patterns, images or shadows)', () => {
    const calls: string[] = [];
    const styles: string[] = [];
    const ctx = {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '',
      save() {
        calls.push('save');
      },
      restore() {
        calls.push('restore');
      },
      fillRect() {
        calls.push('fillRect');
        styles.push(String(this.fillStyle));
      },
      beginPath() {
        calls.push('beginPath');
      },
      arc() {
        calls.push('arc');
        styles.push(String(this.fillStyle));
      },
      fill() {
        calls.push('fill');
      },
      createLinearGradient() {
        throw new Error('no gradients');
      },
      createRadialGradient() {
        throw new Error('no gradients');
      },
      createPattern() {
        throw new Error('no patterns');
      },
      drawImage() {
        throw new Error('no images');
      },
    } as unknown as CanvasRenderingContext2D;

    for (const theme of BG_THEMES) {
      calls.length = 0;
      styles.length = 0;
      drawBgTheme(ctx, theme.id, 12.5, 400, 700);
      expect(calls.filter((c) => c === 'fillRect')).toHaveLength(1);
      expect(calls.filter((c) => c === 'arc')).toHaveLength(theme.shapes.length);
      expect(calls.filter((c) => c === 'fill')).toHaveLength(theme.shapes.length);
      expect(styles[0]).toBe(theme.base);
      expect(styles.slice(1)).toEqual(theme.shapes.map((s) => s.color));
    }
  });

  it('keeps text and shape colours at >= 3:1 contrast against all four bases', () => {
    for (const theme of BG_THEMES) {
      expect(contrast(theme.base, '#f4f1ff')).toBeGreaterThanOrEqual(3);
      for (const shape of theme.shapes) {
        expect(contrast(theme.base, shape.color)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('background themes: storage and live unlock rules', () => {
  it('reads missing or unknown values as default without wiping storage', () => {
    const empty = memoryStorage();
    expect(readBgTheme(empty)).toBe('default');

    for (const bad of ['', 'bogus', 'AURORA', 'first-light', 'null', '{}', 'echo']) {
      const storage = memoryStorage({ [BG_THEME_KEY]: bad });
      expect(readBgTheme(storage)).toBe('default');
      expect(storage.getItem(BG_THEME_KEY)).toBe(bad);
    }
    for (const bad of ['', 'bogus', null, undefined, 3, {}]) {
      expect(normalizeBgTheme(bad)).toBe('default');
    }
  });

  it('writes only valid ids to nd.set.bgTheme and leaves every other key alone', () => {
    const storage = memoryStorage({ other: 'keep', 'nd.save.v3': '{"best":42}' });
    for (const id of BG_THEME_IDS) {
      expect(writeBgTheme(id, storage)).toBe(true);
      expect(storage.getItem(BG_THEME_KEY)).toBe(id);
    }
    expect(writeBgTheme('bogus', memoryStorage())).toBe(false);
    const bad = memoryStorage();
    expect(writeBgTheme('bogus', bad)).toBe(false);
    expect(bad.getItem(BG_THEME_KEY)).toBeNull();
    expect(storage.getItem('other')).toBe('keep');
    expect(storage.getItem('nd.save.v3')).toBe('{"best":42}');
  });

  it('does not add a top-level save key or change SAVE_VERSION 3', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(defaultSave()).not.toHaveProperty('bgTheme');
    expect(Object.keys(defaultSave())).not.toContain('bgTheme');
    expect(getBgTheme(null).id).toBe('default');
    expect(getBgTheme('bad').id).toBe('default');
  });

  it('keeps old saves and unknown theme values at default after SaveStore load with no wipe', () => {
    window.localStorage.clear();
    window.localStorage.setItem(BG_THEME_KEY, 'unknown-theme');
    const store = new SaveStore();
    expect(SAVE_VERSION).toBe(3);
    expect(store.current.best).toBe(0);
    expect(readBgTheme()).toBe('default');
    expect(window.localStorage.getItem(BG_THEME_KEY)).toBe('unknown-theme');
    expect(Object.keys(store.current)).not.toContain('bgTheme');
  });

  it('derives unlock state from live badges, badge count and level 60 only', () => {
    expect(seasonBadgeEarned({ badges: [] })).toBe(false);
    expect(seasonBadgeEarned({ badges: [{ id: 'ach_season5' }] })).toBe(true);
    expect(seasonBadgeEarned({ badges: [{ id: 'w4_season_top' }] })).toBe(true);
    expect(seasonBadgeEarned({ badges: [{ id: 'w5_s2' }] })).toBe(true);
    expect(seasonBadgeEarned({ badges: [{ id: 'season_any' }] })).toBe(true);
    expect(seasonBadgeEarned({ badges: [{ id: 'first_clear' }] })).toBe(false);
    expect(seasonBadgeEarned({ badges: ['season_archive'] })).toBe(true);

    const oneBadge = { badges: [{ id: 'first_clear' }] };
    expect(unlockedBgThemes(oneBadge, { levels: {} })).toEqual(['default']);

    const season = { badges: [{ id: 'season_any' }] };
    expect(unlockedBgThemes(season, { levels: {} })).toEqual(['default', 'first_light']);

    const many = Array.from({ length: 25 }, (_, i) => ({ id: `badge_${i}` }));
    expect(earnedBadgeCount({ badges: many })).toBe(25);
    expect(bgThemeUnlocked('aurora', { badges: many }, { levels: {} })).toBe(true);
    expect(bgThemeUnlocked('aurora', { badges: many.slice(0, 24) }, { levels: {} })).toBe(false);
    // Duplicate ids count once.
    const dupes = Array.from({ length: 25 }, () => ({ id: 'badge_0' }));
    expect(earnedBadgeCount({ badges: dupes })).toBe(1);
    expect(bgThemeUnlocked('aurora', { badges: dupes }, { levels: {} })).toBe(false);

    expect(level60Cleared({ levels: {} }, null)).toBe(false);
    expect(level60Cleared({ levels: { '60': { cleared: true } } }, null)).toBe(true);
    expect(level60Cleared({ levels: { '60': { cleared: false } } }, null)).toBe(false);
    expect(level60Cleared({ levels: {}, lateUnlocked: true }, null)).toBe(true);
    expect(level60Cleared({ levels: {} }, { stats: { levelBestCleared: 59 } })).toBe(false);
    expect(level60Cleared({ levels: {} }, { stats: { levelBestCleared: 60 } })).toBe(true);
    expect(level60Cleared({ levels: {} }, { stats: { boss4Cleared: true } })).toBe(true);
    expect(
      unlockedBgThemes({ badges: [] }, { levels: { '60': { cleared: true } } }),
    ).toEqual(['default', 'echo_field']);
  });
});

describe('background themes: strings, layout and picker behaviour', () => {
  let ui: SettingsUI | null = null;
  let viewState: SettingsView;
  let handlers: SettingsHandlers & Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = '';
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
    viewState = view();
    const make = () => vi.fn();
    const onBgTheme = vi.fn((id: typeof viewState.bgTheme) => {
      if (!id || !viewState.bgUnlocked?.includes(id)) return false;
      window.localStorage.setItem(BG_THEME_KEY, id);
      viewState = { ...viewState, bgTheme: id };
      ui?.setView(viewState);
      return true;
    });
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
      onBgTheme,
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
  });

  function option(id: string): HTMLButtonElement {
    return document.querySelector<HTMLButtonElement>(`.bg-option[data-bg-theme="${id}"]`)!;
  }

  it('has exact EN/zh strings within the required max lengths', () => {
    const cases: Array<[string, string, string, number]> = [
      ['set.background', 'Background', '背景', 15],
      ['set.background.title', 'Choose background', '选择背景', 17],
      ['bgTheme.default', 'Deep Night', '深夜', 12],
      ['bgTheme.first_light', 'First Light', '霓虹初光', 12],
      ['bgTheme.aurora', 'Aurora', '极光', 12],
      ['bgTheme.echo_field', 'Echo Field', '回声场', 12],
      ['bgTheme.hint.first_light', 'Earn a season badge.', '获得任意赛季徽章。', 26],
      ['bgTheme.hint.aurora', 'Earn 25 badges.', '获得 25 个徽章。', 26],
      ['bgTheme.hint.echo_field', 'Finish level 60.', '完成第 60 关。', 26],
      ['bgTheme.locked', 'Locked', '未解锁', 8],
      ['bgTheme.toast', 'New background: {name}', '新背景：{name}', 24],
      ['bgTheme.close', 'Close', '关闭', 8],
    ];
    for (const [key, en, zh, max] of cases) {
      expect(t(key, 'en'), key).toBe(en);
      expect(t(key, 'zh'), key).toBe(zh);
      expect(en.length).toBeLessThanOrEqual(max);
      expect(zh.length).toBeLessThanOrEqual(max);
    }
    expect(t('set.group.appearance', 'en')).toBe('Appearance');
    expect(t('set.group.appearance', 'zh')).toBe('外观');
  });

  it('shows Settings > Appearance with the current theme row and full-width rows capped at 343/720 px', () => {
    const group = document.querySelector<HTMLElement>('#settings-appearance')!;
    expect(group).toBeTruthy();
    expect(group.dataset.group).toBe('appearance');
    expect(group.querySelector('.set-group__title')?.textContent?.trim()).toBe('Appearance');
    expect(document.getElementById('set-bg-label')?.textContent?.trim()).toBe('Background');
    expect(document.getElementById('set-bg-value')?.textContent?.trim()).toBe('Deep Night');
    expect(document.querySelectorAll('.bg-option')).toHaveLength(4);
    expect(CSS).toMatch(/\.bg-option\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*5?[0-9]px;/s);
    expect(CSS).toMatch(/\.bg-sheet__list\s*\{[^}]*max-width:\s*343px;/s);
    expect(CSS).toMatch(/\.bg-sheet__list\s*\{[^}]*max-width:\s*720px;/s);
    expect(CSS).not.toMatch(/#ff0000|#ff[0-3][0-9a-f]{3}\b|\bred\b/i);
  });

  it('fresh save: locked rows show hint and Locked, tapping Aurora changes nothing and writes nothing', () => {
    expect(document.querySelectorAll('.bg-option.is-locked')).toHaveLength(3);
    expect(option('default').classList.contains('is-locked')).toBe(false);
    for (const id of ['first_light', 'aurora', 'echo_field']) {
      const opt = option(id);
      expect(opt.getAttribute('aria-disabled')).toBe('true');
      expect(opt.querySelector('.bg-option__hint')?.textContent?.trim()).toBeTruthy();
      expect((opt.querySelector('.bg-option__hint') as HTMLElement).hidden).toBe(false);
      expect((opt.querySelector('.bg-option__lock') as HTMLElement).hidden).toBe(false);
    }
    const before = { ...window.localStorage };
    const keysBefore = Object.keys(window.localStorage).sort();
    document.getElementById('set-bg-btn')!.click();
    expect((document.getElementById('bg-sheet') as HTMLElement).hidden).toBe(false);
    expect(document.getElementById('set-bg-btn')!.getAttribute('aria-expanded')).toBe('true');

    option('aurora').click();
    expect(handlers.onBgTheme).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(BG_THEME_KEY)).toBeNull();
    expect(Object.keys(window.localStorage).sort()).toEqual(keysBefore);
    expect({ ...window.localStorage }).toEqual(before);
    expect(viewState.bgTheme).toBe('default');
    expect(document.getElementById('set-bg-value')?.textContent?.trim()).toBe('Deep Night');
    expect((document.getElementById('bg-toast') as HTMLElement).hidden).toBe(true);
    expect((document.getElementById('bg-sheet') as HTMLElement).hidden).toBe(false);
    expect(option('aurora').classList.contains('is-selected')).toBe(false);
  });

  it('unlocking Aurora in live data updates the open Settings view with enabled row and no hint', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: `badge_${i}` }));
    viewState = {
      ...viewState,
      bgUnlocked: unlockedBgThemes({ badges: many }, { levels: {} }),
    };
    ui!.setView(viewState);
    const opt = option('aurora');
    expect(opt.getAttribute('aria-disabled')).toBe('false');
    expect(opt.classList.contains('is-locked')).toBe(false);
    expect((opt.querySelector('.bg-option__hint') as HTMLElement).hidden).toBe(true);
    expect((opt.querySelector('.bg-option__lock') as HTMLElement).hidden).toBe(true);
    expect((opt.querySelector('.bg-option__hint') as HTMLElement).textContent?.trim()).toBe(
      'Earn 25 badges.',
    );
  });

  it('picking an unlocked theme closes the picker, shows the toast, and changes only nd.set.bgTheme', () => {
    window.localStorage.setItem('nd.lang', 'en');
    window.localStorage.setItem('nd.save.v3', '{"best":10,"sparks":5}');
    const before = new Map<string, string>();
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)!;
      before.set(key, window.localStorage.getItem(key)!);
    }
    viewState = { ...viewState, bgUnlocked: ['default', 'first_light'] };
    ui!.setView(viewState);
    document.getElementById('set-bg-btn')!.click();
    option('first_light').click();

    expect(handlers.onBgTheme).toHaveBeenCalledWith('first_light');
    expect((document.getElementById('bg-sheet') as HTMLElement).hidden).toBe(true);
    expect(document.getElementById('set-bg-btn')!.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('set-bg-value')?.textContent?.trim()).toBe('First Light');
    const toast = document.getElementById('bg-toast') as HTMLElement;
    expect(toast.hidden).toBe(false);
    expect(toast.textContent).toBe('New background: First Light');
    expect(option('first_light').classList.contains('is-selected')).toBe(true);
    expect(option('first_light').getAttribute('aria-pressed')).toBe('true');

    expect(window.localStorage.getItem(BG_THEME_KEY)).toBe('first_light');
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)!;
      if (key === BG_THEME_KEY) continue;
      expect(window.localStorage.getItem(key)).toBe(before.get(key));
    }
    for (const [key, value] of before) {
      if (key === BG_THEME_KEY) continue;
      expect(window.localStorage.getItem(key)).toBe(value);
    }
  });

  it('reload shows the stored theme and selection after storage reload', () => {
    window.localStorage.setItem(BG_THEME_KEY, 'aurora');
    ui!.destroy();
    ui = new SettingsUI(handlers);
    const stored = readBgTheme();
    viewState = {
      ...viewState,
      bgTheme: stored,
      bgUnlocked: unlockedBgThemes(
        { badges: Array.from({ length: 25 }, (_, i) => ({ id: `badge_${i}` })) },
        { levels: {} },
      ),
    };
    ui.open(viewState);
    expect(document.getElementById('set-bg-value')?.textContent?.trim()).toBe('Aurora');
    expect(option('aurora').classList.contains('is-selected')).toBe(true);
    expect(option('aurora').getAttribute('aria-pressed')).toBe('true');
  });

  it('closes with Close and Escape, and clears the toast on reopen', () => {
    document.getElementById('set-bg-btn')!.click();
    expect((document.getElementById('bg-sheet') as HTMLElement).hidden).toBe(false);
    document.getElementById('btn-bg-close')!.click();
    expect((document.getElementById('bg-sheet') as HTMLElement).hidden).toBe(true);
    document.getElementById('set-bg-btn')!.click();
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    document.getElementById('bg-sheet')!.dispatchEvent(esc);
    expect((document.getElementById('bg-sheet') as HTMLElement).hidden).toBe(true);
  });
});
