import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ONE_THUMB_KEY,
  ONE_THUMB_KEYS,
  SAVE_VERSION,
  SaveStore,
  defaultSave,
  mergeSaves,
  sanitizeSave,
} from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { t } from '../src/game/strings';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/settings.css'), 'utf8');
const ONE_CSS = readFileSync(path.join(ROOT, 'src/oneThumb.css'), 'utf8');
const SAVE_SRC = readFileSync(path.join(ROOT, 'src/game/save.ts'), 'utf8');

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
    oneThumb: false,
    systemReducedMotion: false,
    name: '',
    ...overrides,
  };
}

describe('PASS H item 4: one-thumb layout', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.body.innerHTML = '';
  });

  it('uses nd.set.oneThumb, default false, written on toggle, with SAVE_VERSION 3', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(ONE_THUMB_KEY).toBe('nd.set.oneThumb');
    expect(ONE_THUMB_KEYS).toEqual({ oneThumb: 'nd.set.oneThumb' });
    expect(sanitizeSave({})).toMatchObject({ oneThumb: false });
    expect(sanitizeSave({ oneThumb: 'yes' })).toMatchObject({ oneThumb: false });
    expect(defaultSave()).toMatchObject({ v: 3, oneThumb: false });
    const save = new SaveStore();
    expect(save.current.oneThumb).toBe(false);
    expect(window.localStorage.getItem('nd.set.oneThumb')).toBe('false');
    save.setOneThumb(true);
    expect(window.localStorage.getItem('nd.set.oneThumb')).toBe('true');
    expect(JSON.parse(window.localStorage.getItem('neonDodge.save') || '{}').oneThumb).toBe(true);
    save.setOneThumb(false);
    expect(window.localStorage.getItem('nd.set.oneThumb')).toBe('false');
    // Plain key loads on its own and wins when present.
    window.localStorage.clear();
    window.localStorage.setItem('nd.set.oneThumb', 'true');
    expect(new SaveStore().current.oneThumb).toBe(true);
    // Reset progress keeps the layout preference.
    const kept = new SaveStore().resetProgress(false);
    expect(kept.oneThumb).toBe(true);
  });

  it('merges the newest oneThumb write and does not write the read-only keys', () => {
    const a = { ...defaultSave(), oneThumb: false, oneThumbAt: 10 };
    const b = { ...defaultSave(), oneThumb: true, oneThumbAt: 20 };
    expect(mergeSaves(a, b).oneThumb).toBe(true);
    expect(mergeSaves(b, a).oneThumb).toBe(true);
    expect(SAVE_SRC).not.toContain('nd.set.textSize');
    expect(SAVE_SRC).not.toContain('nd.set.contrast');
  });

  it('ships the exact EN and zh labels and helpers within max length', () => {
    expect(t('set.oneThumb', 'en')).toBe('One-thumb layout');
    expect(t('set.oneThumb', 'zh')).toBe('单手布局');
    expect(t('set.oneThumb.desc', 'en')).toBe('Moves main buttons to the lower screen.');
    expect(t('set.oneThumb.desc', 'zh')).toBe('将主要按钮移到屏幕下方。');
    expect(t('set.oneThumb', 'en').length).toBeLessThanOrEqual(17);
    expect(t('set.oneThumb', 'zh').length).toBeLessThanOrEqual(4);
    expect(t('set.oneThumb.desc', 'en').length).toBeLessThanOrEqual(44);
    expect(t('set.oneThumb.desc', 'zh').length).toBeLessThanOrEqual(14);
  });

  it('places its own switch row near the Calm Play group with the helper under the label', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const calm = doc.getElementById('settings-calm')!;
    const row = calm.querySelector('#set-one-thumb-row')!;
    expect(row).not.toBeNull();
    const label = row.querySelector('label[for="set-one-thumb"]')!;
    const desc = row.querySelector('.set-row__desc')!;
    const input = row.querySelector<HTMLInputElement>('#set-one-thumb')!;
    expect(label.textContent).toBe('One-thumb layout');
    expect(label.getAttribute('data-i18n')).toBe('set.oneThumb');
    expect(desc.textContent).toBe('Moves main buttons to the lower screen.');
    expect(desc.getAttribute('data-i18n')).toBe('set.oneThumb.desc');
    expect(input.type).toBe('checkbox');
    expect(label.compareDocumentPosition(desc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Existing Calm Play rows stay in front of the new row.
    const labels = Array.from(calm.querySelectorAll('.set-row__label')).map((el) => el.getAttribute('for'));
    expect(labels.slice(0, 4)).toEqual(['set-calm-play', 'set-calm-softer', 'set-calm-nobg', 'set-calm-steady']);
    expect(labels[4]).toBe('set-one-thumb');
    // Existing groups stay in order (display was added by the latest base).
    const groups = Array.from(doc.querySelectorAll('#screen-settings .set-group')).map((g) => (g as HTMLElement).dataset.group);
    expect(groups).toEqual(['display', 'appearance', 'language', 'sound', 'controls', 'calm', 'names', 'backup', 'legal', 'about', 'danger', 'errorlog']);
    expect(CSS).toMatch(/\.set-row\s*\{[^}]*min-height:\s*56px;/);
  });

  it('adds the toggle handler and reflects the saved view', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    doc.querySelectorAll('script').forEach((script) => script.remove());
    document.body.innerHTML = doc.body.innerHTML;
    const handlers: SettingsHandlers = {
      onBack: vi.fn(),
      onVolSfx: vi.fn(),
      onVolMusic: vi.fn(),
      onMute: vi.fn(),
      onLang: vi.fn(),
      onCalmPlay: vi.fn(),
      onCalmSofter: vi.fn(),
      onCalmNoBg: vi.fn(),
      onCalmSteady: vi.fn(),
      onOneThumb: vi.fn(),
      onName: vi.fn(() => ''),
      onReset: vi.fn(),
      onDataChanged: vi.fn(),
    };
    const ui = new SettingsUI(handlers);
    try {
      ui.open(view({ oneThumb: false }));
      const input = document.getElementById('set-one-thumb') as HTMLInputElement;
      expect(input.checked).toBe(false);
      input.click();
      expect(handlers.onOneThumb).toHaveBeenCalledWith(true);
      ui.setView(view({ oneThumb: true }));
      expect(input.checked).toBe(true);
    } finally {
      ui.destroy();
    }
  });

  it('keeps the one-thumb CSS static, safe-area aware, capped at 720 px and no red', () => {
    expect(ONE_CSS).toContain("env(safe-area-inset-bottom");
    expect(ONE_CSS).toContain("max-width: 720px");
    expect(ONE_CSS).not.toMatch(/@keyframes|\banimation\b|\btransition\b/i);
    expect(ONE_CSS).not.toMatch(/#ff[0-9a-f]{4}|#[0-9a-f]{0,2}ff[0-9a-f]{0,3}\b/i);
    expect(ONE_CSS).not.toMatch(/\bred\b/i);
    // Toggle off preserves the old layout via display: contents wrappers.
    expect(ONE_CSS).toContain('.home-actions,\n.col-sheet__actions {\n  display: contents;');
    // Home actions include Play and remain compatible with Continue.
    expect(HTML).toContain('id="home-actions"');
    expect(HTML).toContain('id="btn-home-play"');
  });
});
